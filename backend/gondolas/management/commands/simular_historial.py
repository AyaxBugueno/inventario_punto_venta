"""
Genera un historial SIMULADO y realista de alertas cerradas para demostrar los indicadores.

    python manage.py simular_historial --dias 365     # un año de historia
    python manage.py simular_historial --borrar       # elimina todo lo simulado

Las alertas quedan marcadas con simulada=True y la pantalla de Indicadores avisa cuando el
periodo incluye datos simulados. Nunca toca las alertas reales.

Qué hace que se vea real (y no repetido):
  * Volumen diario con estacionalidad: día de la semana, días de pago, vacaciones,
    Fiestas Patrias, Navidad y fin de año; ruido diario y días cerrados (feriados irrenunciables).
  * Cada góndola tiene su propia demanda según su categoría, y cada producto su propensión
    a quebrar (unos pocos concentran muchas alertas, como en la vida real).
  * La mezcla de tipos cambia por categoría (dulces y snacks se desordenan más; bebidas y
    licores quiebran más; aseo se mezcla de lugar).
  * Horario de sala con peaks de almuerzo y tarde, distintos entre semana y fin de semana.
  * Equipo de reposición por turnos, con personas más rápidas o más lentas, días con dotación
    baja y más demora en las horas de mayor carga.
  * Curva de aprendizaje: los primeros meses se responde más lento y hay más falsas alarmas;
    mejora con el uso y con dos reentrenamientos del modelo.
  * Algunas alertas se cierran solas (alguien reacomoda antes de que la tomen) y unas pocas
    cámaras quedan fuera de servicio algunos días.
"""
import math
import random
from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from gondolas.models import AlertaVisual, MetricaQuiebre, PlanogramaSlot

FERIADOS_CERRADO = {(1, 1), (5, 1), (9, 18), (9, 19), (12, 25)}
FACTOR_SEMANA = [1.08, 0.9, 0.88, 0.95, 1.15, 1.38, 1.22]          # lunes..domingo
FACTOR_MES = [0.95, 0.88, 1.06, 0.96, 1.0, 0.94, 1.02, 0.95, 1.12, 1.0, 1.04, 1.22]

# (palabra clave en el nombre de la góndola, demanda, mezcla de tipos Q/QP/DES/MAL, picos especiales)
PERFILES = [
    ('bebida', 1.6, (0.48, 0.27, 0.13, 0.12), {'sep': 1.6, 'dic': 1.5, 'verano': 1.35}),
    ('licor', 1.1, (0.46, 0.22, 0.12, 0.20), {'sep': 2.2, 'dic': 1.9}),
    ('lácteo', 1.5, (0.44, 0.30, 0.12, 0.14), {}),
    ('abarrote', 1.3, (0.40, 0.28, 0.17, 0.15), {}),
    ('snack', 1.2, (0.30, 0.22, 0.34, 0.14), {'sep': 1.4, 'dic': 1.3}),
    ('dulce', 1.0, (0.25, 0.20, 0.40, 0.15), {'dic': 1.5}),
    ('galleta', 1.1, (0.30, 0.25, 0.32, 0.13), {'mar': 1.3}),
    ('panader', 1.2, (0.46, 0.30, 0.14, 0.10), {}),
    ('congelad', 0.9, (0.40, 0.30, 0.15, 0.15), {'verano': 1.4}),
    ('aseo', 0.8, (0.30, 0.24, 0.16, 0.30), {}),
    ('mascota', 0.6, (0.36, 0.26, 0.16, 0.22), {}),
    ('bebé', 0.7, (0.40, 0.28, 0.12, 0.20), {}),
    ('cereal', 1.0, (0.36, 0.28, 0.20, 0.16), {'mar': 1.4}),
    ('café', 0.7, (0.38, 0.27, 0.15, 0.20), {'invierno': 1.3}),
    ('aceite', 0.8, (0.38, 0.26, 0.16, 0.20), {}),
    ('frutos secos', 0.6, (0.34, 0.26, 0.22, 0.18), {'dic': 1.8}),
    ('pasta', 1.0, (0.38, 0.27, 0.18, 0.17), {'invierno': 1.2}),
    ('salsa', 0.8, (0.36, 0.26, 0.18, 0.20), {}),
    ('fiambr', 1.3, (0.46, 0.30, 0.12, 0.12), {'sep': 1.5, 'dic': 1.3}),
]
TIPOS = ['QUIEBRE', 'QUIEBRE_PARCIAL', 'DESORDEN', 'MAL_UBICADO']

# Horario de sala 08:30-22:00: peso por hora (entre semana / fin de semana)
HORAS = list(range(8, 22))
PESO_HORA_SEMANA = [0.5, 1.0, 1.4, 1.7, 2.3, 2.6, 2.0, 1.5, 1.4, 1.8, 2.5, 2.7, 2.0, 1.1]
PESO_HORA_FINDE = [0.4, 1.0, 1.8, 2.5, 2.8, 2.6, 2.2, 1.9, 2.0, 2.3, 2.1, 1.7, 1.2, 0.7]

EQUIPO = [  # (usuario, nombre, apellido, turno, rapidez: <1 = más rápido)
    ('sim_valentina', 'Valentina', 'Soto', 'manana', 0.82),
    ('sim_jorge', 'Jorge', 'Castillo', 'manana', 1.05),
    ('sim_daniela', 'Daniela', 'Pizarro', 'tarde', 0.92),
    ('sim_matias', 'Matías', 'Rojas', 'tarde', 1.22),
    ('sim_camilo', 'Camilo', 'Araya', 'ambos', 1.0),
]
MOTIVOS = [
    ('Falsa alarma (el producto sí está)', 0.62),
    ('Cambio de planograma no publicado', 0.2),
    ('Producto retirado de la venta', 0.1),
    ('Otro motivo', 0.08),
]


def _perfil(nombre):
    n = nombre.lower()
    for clave, demanda, mezcla, picos in PERFILES:
        if clave in n:
            return demanda, mezcla, picos
    return 1.0, (0.38, 0.27, 0.18, 0.17), {}


def _factor_temporada(d: date, picos: dict) -> float:
    f = 1.0
    if d.month == 9 and 8 <= d.day <= 20:
        f *= picos.get('sep', 1.15)
    if d.month == 12 and d.day >= 14:
        f *= picos.get('dic', 1.2)
    if d.month in (1, 2):
        f *= picos.get('verano', 1.0)
    if d.month in (6, 7, 8):
        f *= picos.get('invierno', 1.0)
    if d.month == 3 and d.day <= 15:
        f *= picos.get('mar', 1.0)
    return f


def _poisson(rnd, lam):
    if lam > 40:  # aproximación normal para lambdas grandes
        return max(int(round(rnd.gauss(lam, math.sqrt(lam)))), 0)
    l, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= rnd.random()
        if p <= l:
            return k
        k += 1


class Command(BaseCommand):
    help = 'Crea (o borra) un historial simulado y realista de alertas para la demostración de indicadores.'

    def add_arguments(self, parser):
        parser.add_argument('--dias', type=int, default=365)
        parser.add_argument('--alertas-dia', type=float, default=34.0,
                            help='Promedio de alertas por día en toda la sala (antes de estacionalidad)')
        parser.add_argument('--borrar', action='store_true')
        parser.add_argument('--semilla', type=int, default=2026, help='Cambia la semilla para obtener otro historial')

    def handle(self, *args, **o):
        borradas = AlertaVisual.objects.filter(simulada=True).count()
        AlertaVisual.objects.filter(simulada=True).delete()
        if o['borrar']:
            self.stdout.write(self.style.SUCCESS(f'Eliminadas {borradas} alertas simuladas.'))
            return

        rnd = random.Random(o['semilla'])
        slots = list(PlanogramaSlot.objects.filter(
            planograma__estado='VIGENTE', planograma__gondola__activa=True,
        ).select_related('planograma__gondola', 'producto_esperado'))
        if not slots:
            self.stderr.write('No hay planogramas vigentes: ejecuta primero seed_tienda.')
            return

        equipo = self._equipo()
        jefatura = get_user_model().objects.filter(rol='JEFATURA').first()

        # Demanda por góndola y propensión por producto (cola larga: pocos concentran mucho)
        gondolas = {}
        for s in slots:
            g = s.planograma.gondola
            if g.id not in gondolas:
                demanda, mezcla, picos = _perfil(g.nombre)
                gondolas[g.id] = {'g': g, 'demanda': demanda * rnd.lognormvariate(0, 0.18),
                                  'mezcla': mezcla, 'picos': picos, 'slots': [], 'pesos': []}
            gondolas[g.id]['slots'].append(s)
            gondolas[g.id]['pesos'].append(rnd.lognormvariate(0, 0.7))

        dias = o['dias']
        ahora = timezone.localtime(timezone.now())
        hoy = ahora.date()
        inicio = hoy - timedelta(days=dias - 1)

        # Cámaras fuera de servicio: ~1 evento cada 2 meses, de 1 a 4 días
        caidas = set()
        for _ in range(max(dias // 60, 1)):
            gid = rnd.choice(list(gondolas))
            d0 = inicio + timedelta(days=rnd.randrange(dias))
            for k in range(rnd.randint(1, 4)):
                caidas.add((gid, d0 + timedelta(days=k)))

        # Reentrenamientos del modelo: bajan las falsas alarmas en escalón
        reentrenos = sorted({inicio + timedelta(days=int(dias * f)) for f in (0.25, 0.6)})

        tz = timezone.get_current_timezone()
        demanda_total = sum(x['demanda'] for x in gondolas.values())
        alertas, metricas = [], []

        for i in range(dias):
            d = inicio + timedelta(days=i)
            if (d.month, d.day) in FERIADOS_CERRADO:
                continue
            madurez = min(i / max(dias * 0.35, 1), 1.0)  # 0 al inicio -> 1 tras ~4 meses
            prob_descarte = 0.11 - 0.035 * sum(d >= r for r in reentrenos) + rnd.uniform(-0.01, 0.01)
            dotacion_baja = rnd.random() < 0.08
            finde = d.weekday() >= 5
            pago = d.day <= 4 or 15 <= d.day <= 17
            pesos_hora = PESO_HORA_FINDE if finde else PESO_HORA_SEMANA
            # el modelo deja pasar menos problemas tras cada reentrenamiento
            prob_fn = 0.05 - 0.012 * sum(d >= r for r in reentrenos)
            ruido_dia = rnd.lognormvariate(0, 0.17)

            for gid, info in gondolas.items():
                if (gid, d) in caidas:
                    continue
                lam = (o['alertas_dia'] * info['demanda'] / demanda_total
                       * FACTOR_SEMANA[d.weekday()] * FACTOR_MES[d.month - 1]
                       * _factor_temporada(d, info['picos']) * (1.12 if pago else 1.0) * ruido_dia)
                for _ in range(_poisson(rnd, lam)):
                    hora = rnd.choices(HORAS, weights=pesos_hora)[0]
                    minuto = rnd.randint(30, 59) if hora == 8 else rnd.randint(0, 59)
                    det = timezone.make_aware(
                        timezone.datetime(d.year, d.month, d.day, hora, minuto, rnd.randint(0, 59)), tz)
                    if det >= ahora:
                        continue
                    slot = rnd.choices(info['slots'], weights=info['pesos'])[0]
                    tipo = rnd.choices(TIPOS, weights=info['mezcla'])[0]
                    a, m = self._ciclo(rnd, det, gid, info['g'], slot, tipo, hora, madurez, prob_descarte,
                                       dotacion_baja, pesos_hora[HORAS.index(hora)], equipo, jefatura,
                                       prob_sin_stock=0.025 * _factor_temporada(d, info['picos']) ** 2)
                    alertas.append(a)
                    metricas.append(m)
                    # Falso negativo: el reponedor encuentra en la misma ronda algo que el sistema no vio
                    if a.tomada_por and rnd.random() < prob_fn:
                        otro = rnd.choice(info['slots'])
                        cuando = a.tomada_en + timedelta(minutes=rnd.uniform(1, 6))
                        if cuando < ahora:
                            alertas.append(AlertaVisual(
                                gondola_id=gid, slot=otro, producto=otro.producto_esperado,
                                tipo=rnd.choices(TIPOS, weights=(0.25, 0.35, 0.25, 0.15))[0],
                                accion_sugerida='ORDENAR', simulada=True, origen='MANUAL',
                                resultado='FALSO_NEGATIVO', estado='RESUELTA', detectada_en=cuando,
                                tomada_por=a.tomada_por, tomada_en=cuando, resuelta_por=a.tomada_por,
                                resuelta_en=cuando + timedelta(minutes=rnd.uniform(1, 5))))
                            metricas.append(None)

        self._guardar(alertas, metricas)
        self.stdout.write(self.style.SUCCESS(
            f'Historial simulado: {len(alertas)} alertas en {dias} días '
            f'({len(alertas) / max(dias, 1):.1f} por día en promedio).'))

    # ------------------------------------------------------------------
    def _equipo(self):
        User = get_user_model()
        equipo = []
        for username, nombre, apellido, turno, rapidez in EQUIPO:
            u, creado = User.objects.get_or_create(username=username, defaults={
                'first_name': nombre, 'last_name': apellido, 'rol': 'REPONEDOR', 'is_active': False})
            if creado:
                u.set_unusable_password()
                u.save()
            equipo.append((u, turno, rapidez))
        real = User.objects.filter(username='reponedor').first()
        if real:
            equipo.append((real, 'ambos', 1.0))
        return equipo

    def _ciclo(self, rnd, det, gid, gondola, slot, tipo, hora, madurez, prob_descarte,
               dotacion_baja, carga_hora, equipo, jefatura, prob_sin_stock=0.03):
        turno = 'manana' if hora < 15 else 'tarde'
        candidatos = [e for e in equipo if e[1] in (turno, 'ambos')] or equipo
        persona, _, rapidez = rnd.choice(candidatos)

        lenta = (1.0 + 0.9 * (1 - madurez)) * rapidez * (1.45 if dotacion_baja else 1.0) * (0.85 + 0.12 * carga_hora)
        base = {'QUIEBRE': 1.0, 'QUIEBRE_PARCIAL': 0.9, 'DESORDEN': 0.75, 'MAL_UBICADO': 0.85}[tipo]
        reaccion = 3.2 * lenta * rnd.lognormvariate(0, 0.55)
        trabajo = 6.5 * base * lenta * rnd.lognormvariate(0, 0.45)
        if rnd.random() < 0.03:  # cola larga: horas punta, colación, cambio de turno
            reaccion += rnd.uniform(25, 70)

        a = AlertaVisual(gondola_id=gid, slot=slot, producto=slot.producto_esperado, tipo=tipo,
                         accion_sugerida='REPONER' if tipo.startswith('QUIEBRE') else 'ORDENAR',
                         simulada=True, detectada_en=det)
        u = rnd.random()
        if u < prob_descarte:  # falsa alarma: la descarta el reponedor en góndola o la jefatura al revisar la captura
            a.estado = 'DESCARTADA'
            a.resuelta_en = det + timedelta(minutes=rnd.uniform(1, 9))
            a.resuelta_por = persona if rnd.random() < 0.6 else jefatura
            a.motivo_descarte = rnd.choices([m for m, _ in MOTIVOS], [w for _, w in MOTIVOS])[0]
            operativo = any(k in a.motivo_descarte.lower() for k in ('planograma', 'retirado'))
            a.resultado = '' if operativo else 'FALSO_POSITIVO'
        elif u < prob_descarte + (0.15 if tipo == 'DESORDEN' else 0.07):
            # se corrige sola (un cliente o un reponedor de marca reacomoda) antes de que la tomen
            a.estado = 'RESUELTA'
            a.resuelta_en = det + timedelta(minutes=rnd.uniform(1.5, max(reaccion, 2.5)))
            a.resultado = 'AUTO'
        elif tipo.startswith('QUIEBRE') and rnd.random() < prob_sin_stock:
            # no hay producto en bodega: queda en espera hasta que llega el pedido
            a.estado = 'RESUELTA'
            a.tomada_por = persona
            a.tomada_en = det + timedelta(minutes=reaccion)
            a.sin_stock_en = a.tomada_en + timedelta(minutes=rnd.uniform(2, 6))
            a.resuelta_en = a.sin_stock_en + timedelta(hours=rnd.choice([3, 5, 20, 26, 44]) * rnd.uniform(0.7, 1.3))
            a.resuelta_por = persona if rnd.random() < 0.5 else None
            a.resultado = 'SIN_STOCK'
        else:
            a.estado = 'RESUELTA'
            a.tomada_por = persona
            a.tomada_en = det + timedelta(minutes=reaccion)
            a.resuelta_en = a.tomada_en + timedelta(minutes=trabajo)
            # 70 %: la marca el reponedor; 30 %: la cierra la cámara antes (cierre automático)
            a.resuelta_por = persona if rnd.random() < 0.7 else None
            a.resultado = 'CORREGIDO'
            # Producto hundido: había unidades atrás y bastó con traerlas al frente. Es mucho más
            # común donde la cámara solo ve el frente (niveles bajos) y el frenteo es más rápido.
            p_frenteo = (0.44 if slot.visibilidad == 'FRONTAL' else 0.07) * (0.8 if tipo == 'QUIEBRE' else 1.15)
            if tipo.startswith('QUIEBRE') and a.resuelta_por and rnd.random() < p_frenteo:
                a.resuelta_en = a.tomada_en + timedelta(minutes=trabajo * rnd.uniform(0.35, 0.6))
                a.resultado = 'FRENTEADO'

        m = None
        if tipo.startswith('QUIEBRE') and a.estado == 'RESUELTA':
            seg = int((a.resuelta_en - det).total_seconds())
            precio = slot.producto_esperado.precio_venta or 1500
            unidades = max(rnd.gauss(2.2, 0.8), 0.2) * seg / 3600
            m = (seg, round(unidades, 2), round(unidades * precio))
        return a, m

    @transaction.atomic
    def _guardar(self, alertas, metricas):
        campo = AlertaVisual._meta.get_field('detectada_en')
        campo.auto_now_add = False  # respetar las fechas simuladas
        try:
            for k in range(0, len(alertas), 2000):
                creadas = AlertaVisual.objects.bulk_create(alertas[k:k + 2000])
                MetricaQuiebre.objects.bulk_create([
                    MetricaQuiebre(alerta=a, duracion_segundos=m[0], unidades_perdidas_estimadas=m[1],
                                   venta_perdida_pesos=m[2])
                    for a, m in zip(creadas, metricas[k:k + 2000]) if m
                ])
        finally:
            campo.auto_now_add = True
