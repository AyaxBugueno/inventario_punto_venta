"""
Edición de planogramas desde la web.

Flujo (versionado, nunca se edita el planograma VIGENTE en caliente):

    VIGENTE ──(crear_o_obtener_borrador)──▶ BORRADOR (copia editable)
    BORRADOR ──(guardar_borrador)──────────▶ BORRADOR (zonas reemplazadas)
    BORRADOR ──(publicar_borrador)─────────▶ VIGENTE  (el anterior pasa a ARCHIVADO)

Por qué así: AlertaVisual y SlotEstado cuelgan de PlanogramaSlot con CASCADE.
Si se editaran o borraran zonas del planograma vigente se perdería el historial
de alertas y de pérdidas, y el motor de visión evaluaría a medio cambiar.
"""
from django.db import transaction
from django.db.models import Max
from django.utils import timezone

from .models import AlertaVisual, Gondola, Planograma, PlanogramaSlot
from .services import EstimadorPerdidasService

ESTADOS_ABIERTOS = ['PENDIENTE', 'EN_REPOSICION']
TIPOS_CON_PERDIDA = ['QUIEBRE', 'QUIEBRE_PARCIAL']


class PlanogramaError(Exception):
    """Error de negocio al editar o publicar un planograma (se responde como 400)."""


def asignar_niveles_y_posiciones(slots: list) -> list:
    """
    Deriva `nivel` (fila, de arriba hacia abajo) y `posicion` (de izquierda a
    derecha) a partir de la geometría de cada zona. Así el usuario solo mueve
    cajas y nunca tiene que numerar nada.

    Una zona pertenece a la fila actual si su centro vertical cae dentro del
    rango vertical de la primera zona de esa fila.
    (Hay una versión espejo en el frontend: geometry.ts → asignarNiveles.)
    """
    ordenadas = sorted(slots, key=lambda s: (s['roi_y_min'] + s['roi_y_max']) / 2)
    filas = []
    for s in ordenadas:
        cy = (s['roi_y_min'] + s['roi_y_max']) / 2
        if filas and filas[-1][0]['roi_y_min'] <= cy <= filas[-1][0]['roi_y_max']:
            filas[-1].append(s)
        else:
            filas.append([s])

    for nivel, fila in enumerate(filas, start=1):
        fila.sort(key=lambda s: (s['roi_x_min'] + s['roi_x_max']) / 2)
        for posicion, s in enumerate(fila, start=1):
            s['nivel'] = nivel
            s['posicion'] = posicion
    return slots


def _bloquear_gondola(gondola_id: int) -> Gondola:
    # Mismo lock que usa el motor de alertas: publicar y procesar un snapshot se serializan.
    return Gondola.objects.select_for_update().get(pk=gondola_id)


def _borrador_de(gondola: Gondola):
    return gondola.planogramas.filter(estado='BORRADOR').first()


def _vigente_de(gondola: Gondola):
    return gondola.planogramas.filter(estado='VIGENTE').first()


def cargar_planograma(planograma_id: int):
    """Planograma con sus zonas y productos ya cargados (para serializar sin N+1)."""
    return (
        Planograma.objects.prefetch_related('slots__producto_esperado')
        .get(pk=planograma_id)
    )


@transaction.atomic
def crear_o_obtener_borrador(gondola_id: int):
    """
    Devuelve (borrador, creado). Si ya hay un borrador lo reutiliza: solo existe
    uno por góndola. Si hay un planograma vigente lo copia; si no (góndola nueva)
    parte vacío.
    """
    gondola = _bloquear_gondola(gondola_id)
    borrador = _borrador_de(gondola)
    if borrador:
        return borrador, False

    vigente = _vigente_de(gondola)
    version = (gondola.planogramas.aggregate(m=Max('version'))['m'] or 0) + 1
    borrador = Planograma.objects.create(
        gondola=gondola,
        version=version,
        estado='BORRADOR',
        umbral_apertura_snapshots=vigente.umbral_apertura_snapshots if vigente else 3,
        umbral_cierre_snapshots=vigente.umbral_cierre_snapshots if vigente else 2,
    )
    if vigente:
        PlanogramaSlot.objects.bulk_create([
            PlanogramaSlot(
                planograma=borrador,
                nivel=s.nivel,
                posicion=s.posicion,
                producto_esperado_id=s.producto_esperado_id,
                facing_esperado=s.facing_esperado,
                minimo_visible=s.minimo_visible,
                visibilidad=s.visibilidad,
                roi_x_min=s.roi_x_min,
                roi_y_min=s.roi_y_min,
                roi_x_max=s.roi_x_max,
                roi_y_max=s.roi_y_max,
            )
            for s in vigente.slots.all()
        ])
    return borrador, True


@transaction.atomic
def guardar_borrador(gondola_id: int, umbral_apertura: int, umbral_cierre: int, slots: list):
    """
    Reemplaza por completo las zonas del borrador. Es seguro borrar y recrear:
    un borrador nunca tiene alertas ni estado en vivo asociados.
    `slots` son diccionarios ya validados (producto_esperado es una instancia).
    """
    gondola = _bloquear_gondola(gondola_id)
    borrador = _borrador_de(gondola)
    if borrador is None:
        raise PlanogramaError('No hay un borrador abierto. Inicia la edición primero.')

    asignar_niveles_y_posiciones(slots)

    borrador.slots.all().delete()
    PlanogramaSlot.objects.bulk_create([
        PlanogramaSlot(
            planograma=borrador,
            nivel=s['nivel'],
            posicion=s['posicion'],
            producto_esperado=s['producto_esperado'],
            facing_esperado=s['facing_esperado'],
            minimo_visible=s['minimo_visible'],
            visibilidad=s.get('visibilidad', 'COMPLETA'),
            roi_x_min=s['roi_x_min'],
            roi_y_min=s['roi_y_min'],
            roi_x_max=s['roi_x_max'],
            roi_y_max=s['roi_y_max'],
        )
        for s in slots
    ])
    borrador.umbral_apertura_snapshots = umbral_apertura
    borrador.umbral_cierre_snapshots = umbral_cierre
    borrador.save(update_fields=['umbral_apertura_snapshots', 'umbral_cierre_snapshots'])
    return borrador


@transaction.atomic
def descartar_borrador(gondola_id: int) -> bool:
    gondola = _bloquear_gondola(gondola_id)
    borrador = _borrador_de(gondola)
    if borrador is None:
        return False
    borrador.delete()
    return True


@transaction.atomic
def publicar_borrador(gondola_id: int, usuario):
    """
    Promueve el borrador a VIGENTE y archiva el anterior. Devuelve
    (planograma_publicado, alertas_cerradas).

    Las alertas abiertas del planograma anterior dejan de tener sentido (sus
    zonas ya no se evalúan), así que se cierran. Se cierran como RESUELTA y no
    como DESCARTADA a propósito: las descartadas se excluyen de los KPI de
    pérdida, y editar el planograma no debe borrar la venta perdida ya ocurrida.
    El motivo queda anotado en `motivo_descarte`.
    """
    gondola = _bloquear_gondola(gondola_id)
    borrador = _borrador_de(gondola)
    if borrador is None:
        raise PlanogramaError('No hay un borrador para publicar.')
    if not borrador.slots.exists():
        raise PlanogramaError('El planograma no tiene zonas. Agrega al menos una antes de publicar.')

    ahora = timezone.now()
    cerradas = 0
    vigente = _vigente_de(gondola)

    if vigente:
        abiertas = AlertaVisual.objects.filter(
            gondola=gondola, slot__planograma=vigente, estado__in=ESTADOS_ABIERTOS
        ).select_related('producto')
        for alerta in abiertas:
            alerta.estado = 'RESUELTA'
            alerta.resuelta_en = ahora
            alerta.resuelta_por = usuario
            alerta.motivo_descarte = (
                f'Cerrada por cambio de planograma (v{vigente.version} → v{borrador.version})'
            )
            alerta.save(update_fields=['estado', 'resuelta_en', 'resuelta_por', 'motivo_descarte'])
            if alerta.tipo in TIPOS_CON_PERDIDA:
                EstimadorPerdidasService.consolidar_metrica_alerta(alerta)  # congela la pérdida
            cerradas += 1

        # Primero archivar: la restricción única permite solo un VIGENTE por góndola.
        vigente.estado = 'ARCHIVADO'
        vigente.save(update_fields=['estado'])

    borrador.estado = 'VIGENTE'
    borrador.publicado_en = ahora
    borrador.save(update_fields=['estado', 'publicado_en'])
    return borrador, cerradas
