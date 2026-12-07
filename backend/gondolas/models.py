from django.db import models

# Create your models here.
from django.db import models
from django.db.models import Q
from django.conf import settings
from modulo_principal.models import Categoria, Producto


class Gondola(models.Model):
    codigo = models.CharField(max_length=30, unique=True)
    nombre = models.CharField(max_length=120)
    categoria = models.ForeignKey(
        Categoria,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='gondolas'
    )
    ubicacion = models.CharField(max_length=150, blank=True, default='Pasillo Principal')
    activa = models.BooleanField(default=True)
    ultimo_latido = models.DateTimeField(null=True, blank=True)
    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'gondola'
        ordering = ['codigo']

    def __str__(self):
        return f"{self.codigo} - {self.nombre}"


class Planograma(models.Model):
    ESTADOS = [
        ('BORRADOR', 'Borrador'),
        ('VIGENTE', 'Vigente'),
        ('ARCHIVADO', 'Archivado'),
    ]

    gondola = models.ForeignKey(Gondola, on_delete=models.CASCADE, related_name='planogramas')
    version = models.PositiveIntegerField(default=1)
    estado = models.CharField(max_length=15, choices=ESTADOS, default='VIGENTE')
    umbral_apertura_snapshots = models.PositiveIntegerField(
        default=3,
        help_text="Snapshots consecutivos necesarios para disparar alerta"
    )
    umbral_cierre_snapshots = models.PositiveIntegerField(
        default=2,
        help_text="Snapshots consecutivos en orden para resolver alerta automáticamente"
    )
    publicado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'planograma'
        constraints = [
            models.UniqueConstraint(fields=['gondola', 'version'], name='unique_gondola_version'),
            models.UniqueConstraint(
                fields=['gondola'],
                condition=Q(estado='VIGENTE'),
                name='unique_planograma_vigente_por_gondola'
            ),
        ]

    def __str__(self):
        return f"Planograma {self.gondola.codigo} v{self.version} ({self.estado})"


class PlanogramaSlot(models.Model):
    planograma = models.ForeignKey(Planograma, on_delete=models.CASCADE, related_name='slots')
    nivel = models.PositiveSmallIntegerField(help_text="1=Superior, 2=Medio, 3=Inferior")
    posicion = models.PositiveSmallIntegerField(help_text="Orden de izquierda a derecha (1, 2...)")
    producto_esperado = models.ForeignKey(
        Producto,
        on_delete=models.PROTECT,
        related_name='slots_asignados'
    )
    facing_esperado = models.PositiveSmallIntegerField(default=1)
    minimo_visible = models.PositiveSmallIntegerField(default=1)

    # Qué alcanza a ver la cámara en esta zona. En los niveles altos (sin repisa encima) ve
    # toda la profundidad; en los bajos solo el frente, así que un frente vacío puede ser
    # producto hundido: la instrucción es frentear primero y reponer solo si no queda atrás.
    VISIBILIDADES = [
        ('COMPLETA', 'Profundidad completa'),
        ('FRONTAL', 'Solo el frente'),
    ]
    visibilidad = models.CharField(max_length=10, choices=VISIBILIDADES, default='COMPLETA')

    # Región de Interés (ROI) en coordenadas normalizadas (0.0 a 1.0)
    roi_x_min = models.FloatField(default=0.0)
    roi_y_min = models.FloatField(default=0.0)
    roi_x_max = models.FloatField(default=1.0)
    roi_y_max = models.FloatField(default=1.0)

    class Meta:
        db_table = 'planograma_slot'
        ordering = ['nivel', 'posicion']
        constraints = [
            models.UniqueConstraint(
                fields=['planograma', 'nivel', 'posicion'],
                name='unique_slot_por_planograma'
            )
        ]

    def __str__(self):
        return f"Góndola {self.planograma.gondola.codigo} [N{self.nivel}-P{self.posicion}] -> {self.producto_esperado.nombre}"

    def contiene_punto(self, cx: float, cy: float) -> bool:
        return (self.roi_x_min <= cx <= self.roi_x_max) and (self.roi_y_min <= cy <= self.roi_y_max)


class AsignacionReponedor(models.Model):
    """
    Qué alertas le corresponden a cada reponedor:
      - INTERNO (personal del supermercado): sus góndolas o zona de trabajo.
      - EXTERNO (mercaderista de una marca): los productos de sus marcas, estén donde estén.
    Sin góndolas ni marcas asignadas, el reponedor ve todas las alertas.
    """
    TIPOS = [('INTERNO', 'Personal interno'), ('EXTERNO', 'Reponedor externo (marca)')]
    usuario = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='asignacion')
    tipo = models.CharField(max_length=10, choices=TIPOS, default='INTERNO')
    empresa = models.CharField(max_length=150, blank=True, default='',
                               help_text="Proveedor o agencia del reponedor externo")
    gondolas = models.ManyToManyField(Gondola, blank=True, related_name='reponedores')
    marcas = models.ManyToManyField('modulo_principal.Marca', blank=True, related_name='reponedores')
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'asignacion_reponedor'

    def __str__(self):
        return f"{self.usuario} · {self.get_tipo_display()}"

    def filtrar(self, qs):
        """Limita un queryset de AlertaVisual a lo que le corresponde (más las que ya tomó)."""
        if self.tipo == 'EXTERNO':
            ids = list(self.marcas.values_list('id', flat=True))
            return qs.filter(Q(producto__marca_id__in=ids) | Q(tomada_por=self.usuario_id)) if ids else qs
        ids = list(self.gondolas.values_list('id', flat=True))
        return qs.filter(Q(gondola_id__in=ids) | Q(tomada_por=self.usuario_id)) if ids else qs


def alertas_para(usuario, qs):
    """La jefatura y TI ven todo; cada reponedor, solo su zona o sus marcas."""
    if not getattr(usuario, 'es_reponedor', False):
        return qs
    asignacion = AsignacionReponedor.objects.filter(usuario=usuario).first()
    return asignacion.filtrar(qs) if asignacion else qs


class ClaseDeteccion(models.Model):
    ROLES = [
        ('PRODUCTO_OK', 'Producto Correcto'),
        ('DESORDENADO', 'Producto Desordenado'),
        ('INTRUSO', 'Producto Intruso'),
    ]

    nombre_clase_yolo = models.CharField(max_length=80, unique=True)
    rol = models.CharField(max_length=20, choices=ROLES, default='PRODUCTO_OK')
    producto = models.ForeignKey(
        Producto,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='clases_yolo'
    )

    class Meta:
        db_table = 'clase_deteccion'

    def __str__(self):
        return f"{self.nombre_clase_yolo} ({self.rol})"


class SlotEstado(models.Model):
    ESTADOS_VIVOS = [
        ('OK', 'Correcto'),
        ('QUIEBRE', 'Quiebre de Stock'),
        ('QUIEBRE_PARCIAL', 'Quiebre Parcial / Bajo Mínimo'),
        ('DESORDEN', 'Facing / Producto Desordenado'),
        ('MAL_UBICADO', 'Producto Mal Ubicado'),
    ]

    slot = models.OneToOneField(PlanogramaSlot, on_delete=models.CASCADE, related_name='estado_vivo')
    estado_actual = models.CharField(max_length=20, choices=ESTADOS_VIVOS, default='OK')
    estado_candidato = models.CharField(max_length=20, choices=ESTADOS_VIVOS, default='OK')
    snapshots_candidato = models.PositiveIntegerField(default=0)
    snapshots_ok = models.PositiveIntegerField(default=0)
    facing_detectado = models.PositiveSmallIntegerField(default=0)
    actualizado_en = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'slot_estado'


class AlertaVisual(models.Model):
    TIPOS = [
        ('QUIEBRE', 'Quiebre de exhibición'),
        ('QUIEBRE_PARCIAL', 'Facing insuficiente'),
        ('DESORDEN', 'Desorden de góndola'),
        ('MAL_UBICADO', 'Fuera de planograma'),
    ]

    ESTADOS = [
        ('PENDIENTE', 'Pendiente'),
        ('EN_REPOSICION', 'En Reposición'),
        ('RESUELTA', 'Resuelta'),
        ('DESCARTADA', 'Descartada'),
    ]

    ACCIONES = [
        ('REPONER', 'Reposición Disponible en Bodega'),
        ('SIN_EXISTENCIAS', 'Quiebre Total / Sin Stock en Tienda'),
        ('ORDENAR', 'Reacomodar Góndola (Facing/Planograma)'),
    ]

    gondola = models.ForeignKey(Gondola, on_delete=models.CASCADE, related_name='alertas')
    slot = models.ForeignKey(PlanogramaSlot, on_delete=models.CASCADE, related_name='alertas')
    producto = models.ForeignKey(Producto, on_delete=models.PROTECT, related_name='alertas_visuales')
    tipo = models.CharField(max_length=20, choices=TIPOS)
    estado = models.CharField(max_length=20, choices=ESTADOS, default='PENDIENTE')
    accion_sugerida = models.CharField(max_length=25, choices=ACCIONES)
    stock_momento_deteccion = models.IntegerField(default=0)

    detectada_en = models.DateTimeField(auto_now_add=True)
    tomada_en = models.DateTimeField(null=True, blank=True)
    tomada_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='alertas_tomadas'
    )
    resuelta_en = models.DateTimeField(null=True, blank=True)
    resuelta_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='alertas_resueltas'
    )
    motivo_descarte = models.CharField(max_length=255, blank=True, default='')
    # Captura que confirmó la alerta (se congela al abrirla; ver frames.guardar_evidencia)
    evidencia_en = models.DateTimeField(null=True, blank=True)
    # Alertas generadas por el comando simular_historial (solo para demostración)
    simulada = models.BooleanField(default=False)

    # Cómo terminó la alerta, según quien la atendió (retroalimentación para medir el modelo)
    RESULTADOS = [
        ('CORREGIDO', 'Corregida en góndola'),
        ('FRENTEADO', 'Producto traído al frente (no faltaba producto)'),
        ('AUTO', 'Cerrada sola por la cámara'),
        ('FALSO_POSITIVO', 'Falso positivo'),
        ('FALSO_NEGATIVO', 'Falso negativo (reportado por una persona)'),
        ('SIN_STOCK', 'Sin stock en bodega'),
    ]
    ORIGENES = [('SISTEMA', 'Detectada por el sistema'), ('MANUAL', 'Reportada por una persona')]
    resultado = models.CharField(max_length=20, choices=RESULTADOS, blank=True, default='')
    origen = models.CharField(max_length=10, choices=ORIGENES, default='SISTEMA')
    # El reponedor no pudo reponer porque no hay producto en bodega: la alerta queda en espera
    # (sale de la cola de reposición) y se cierra sola cuando la góndola vuelve a estar correcta.
    sin_stock_en = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'alerta_visual'
        ordering = ['-detectada_en']
        constraints = [
            models.UniqueConstraint(
                fields=['slot', 'tipo'],
                condition=Q(estado__in=['PENDIENTE', 'EN_REPOSICION']),
                name='unique_alerta_abierta_por_slot_y_tipo'
            )
        ]


class MetricaQuiebre(models.Model):
    alerta = models.OneToOneField(AlertaVisual, on_delete=models.CASCADE, related_name='metrica')
    duracion_segundos = models.PositiveIntegerField(default=0)
    tasa_venta_hora_aplicada = models.FloatField(default=0.0)
    unidades_perdidas_estimadas = models.FloatField(default=0.0)
    venta_perdida_pesos = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    calculado_en = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'metrica_quiebre'


class PerfilVentaProducto(models.Model):
    producto = models.ForeignKey(Producto, on_delete=models.CASCADE, related_name='perfiles_venta')
    dia_semana = models.PositiveSmallIntegerField(help_text="0=Lunes ... 6=Domingo")
    hora = models.PositiveSmallIntegerField(help_text="0 a 23 hrs")
    unidades_hora_promedio = models.FloatField(default=0.0)
    muestras_dias = models.PositiveIntegerField(default=1)

    class Meta:
        db_table = 'perfil_venta_producto'
        constraints = [
            models.UniqueConstraint(
                fields=['producto', 'dia_semana', 'hora'],
                name='unique_perfil_producto_dia_hora'
            )
        ]


from .models_plano import * # noqa