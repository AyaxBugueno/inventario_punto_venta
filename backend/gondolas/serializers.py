from rest_framework import serializers
from modulo_principal.models import Producto
from .models import Gondola, Planograma, PlanogramaSlot, SlotEstado, AlertaVisual, MetricaQuiebre
from .services import EstimadorPerdidasService


class SlotEstadoSerializer(serializers.ModelSerializer):
    class Meta:
        model = SlotEstado
        fields = ['estado_actual', 'facing_detectado', 'actualizado_en']


class PlanogramaSlotSerializer(serializers.ModelSerializer):
    producto_nombre = serializers.CharField(source='producto_esperado.nombre', read_only=True)
    producto_codigo = serializers.CharField(source='producto_esperado.codigo_serie', read_only=True)
    stock_actual = serializers.IntegerField(source='producto_esperado.stock_actual', read_only=True)
    precio_venta = serializers.DecimalField(
        source='producto_esperado.precio_venta', max_digits=10, decimal_places=2, read_only=True
    )
    estado_vivo = SlotEstadoSerializer(read_only=True)

    class Meta:
        model = PlanogramaSlot
        fields = [
            'id', 'nivel', 'posicion', 'producto_esperado', 'producto_nombre',
            'producto_codigo', 'stock_actual', 'precio_venta', 'facing_esperado',
            'minimo_visible', 'visibilidad', 'roi_x_min', 'roi_y_min', 'roi_x_max', 'roi_y_max',
            'estado_vivo'
        ]


class MetricaQuiebreSerializer(serializers.ModelSerializer):
    class Meta:
        model = MetricaQuiebre
        fields = [
            'duracion_segundos', 'tasa_venta_hora_aplicada',
            'unidades_perdidas_estimadas', 'venta_perdida_pesos', 'calculado_en'
        ]


class AlertaVisualSerializer(serializers.ModelSerializer):
    gondola_codigo = serializers.CharField(source='gondola.codigo', read_only=True)
    gondola_nombre = serializers.CharField(source='gondola.nombre', read_only=True)
    producto_nombre = serializers.CharField(source='producto.nombre', read_only=True)
    producto_codigo = serializers.CharField(source='producto.codigo_serie', read_only=True)
    stock_actual_bodega = serializers.IntegerField(source='producto.stock_actual', read_only=True)
    nivel_slot = serializers.IntegerField(source='slot.nivel', read_only=True)
    posicion_slot = serializers.IntegerField(source='slot.posicion', read_only=True)
    visibilidad = serializers.CharField(source='slot.visibilidad', read_only=True)
    metrica_en_vivo = serializers.SerializerMethodField()

    class Meta:
        model = AlertaVisual
        fields = [
            'id', 'gondola', 'gondola_codigo', 'gondola_nombre',
            'slot', 'nivel_slot', 'posicion_slot', 'visibilidad',
            'producto', 'producto_nombre', 'producto_codigo',
            'tipo', 'estado', 'accion_sugerida',
            'stock_momento_deteccion', 'stock_actual_bodega',
            'detectada_en', 'tomada_en', 'resuelta_en', 'motivo_descarte',
            'resultado', 'origen', 'sin_stock_en', 'metrica_en_vivo'
        ]

    def get_metrica_en_vivo(self, obj):
        if obj.tipo not in ['QUIEBRE', 'QUIEBRE_PARCIAL']:
            return None
        metrica = EstimadorPerdidasService.consolidar_metrica_alerta(obj)
        return MetricaQuiebreSerializer(metrica).data


class GondolaMonitorSerializer(serializers.ModelSerializer):
    categoria_nombre = serializers.CharField(source='categoria.nombre', read_only=True)
    alertas_activas_count = serializers.SerializerMethodField()
    slots = serializers.SerializerMethodField()
    planograma = serializers.SerializerMethodField()

    class Meta:
        model = Gondola
        fields = [
            'id', 'codigo', 'nombre', 'categoria', 'categoria_nombre',
            'ubicacion', 'activa', 'ultimo_latido', 'alertas_activas_count', 'slots',
            'planograma',
        ]

    def get_planograma(self, obj):
        vigente = obj.planogramas.filter(estado='VIGENTE').first()
        return {
            'version': vigente.version if vigente else None,
            'publicado_en': vigente.publicado_en if vigente else None,
            'tiene_borrador': obj.planogramas.filter(estado='BORRADOR').exists(),
        }

    def get_alertas_activas_count(self, obj):
        return obj.alertas.filter(estado__in=['PENDIENTE', 'EN_REPOSICION']).count()

    def get_slots(self, obj):
        planograma = obj.planogramas.filter(estado='VIGENTE').first()
        if not planograma:
            return []
        slots = planograma.slots.select_related('producto_esperado', 'estado_vivo').all()
        return PlanogramaSlotSerializer(slots, many=True).data


class DeteccionItemInputSerializer(serializers.Serializer):
    class_name = serializers.CharField()
    confidence = serializers.FloatField()
    cx = serializers.FloatField()
    cy = serializers.FloatField()
    w = serializers.FloatField(required=False, default=0.0)
    h = serializers.FloatField(required=False, default=0.0)


class SnapshotIngestaSerializer(serializers.Serializer):
    gondola_codigo = serializers.CharField()
    detections = DeteccionItemInputSerializer(many=True)


# ---------------------------------------------------------------------------
# Editor de planogramas
# ---------------------------------------------------------------------------
LADO_MINIMO = 0.02  # una zona no puede medir menos del 2% del ancho/alto del frame


class SlotEditorSerializer(serializers.ModelSerializer):
    """Lectura de una zona para el editor (sin estado en vivo)."""
    producto_nombre = serializers.CharField(source='producto_esperado.nombre', read_only=True)
    producto_codigo = serializers.CharField(source='producto_esperado.codigo_serie', read_only=True)
    stock_actual = serializers.IntegerField(source='producto_esperado.stock_actual', read_only=True)

    class Meta:
        model = PlanogramaSlot
        fields = [
            'id', 'nivel', 'posicion', 'producto_esperado', 'producto_nombre',
            'producto_codigo', 'stock_actual', 'facing_esperado', 'minimo_visible', 'visibilidad',
            'roi_x_min', 'roi_y_min', 'roi_x_max', 'roi_y_max',
        ]


class PlanogramaEditorSerializer(serializers.ModelSerializer):
    slots = SlotEditorSerializer(many=True, read_only=True)

    class Meta:
        model = Planograma
        fields = [
            'id', 'version', 'estado', 'umbral_apertura_snapshots',
            'umbral_cierre_snapshots', 'publicado_en', 'slots',
        ]


class SlotEditorInputSerializer(serializers.Serializer):
    """Una zona tal como la envía el editor. nivel/posicion se derivan en el servidor."""
    producto_esperado = serializers.PrimaryKeyRelatedField(queryset=Producto.objects.all())
    facing_esperado = serializers.IntegerField(min_value=1, max_value=20, default=1)
    minimo_visible = serializers.IntegerField(min_value=1, max_value=20, default=1)
    visibilidad = serializers.ChoiceField(choices=['COMPLETA', 'FRONTAL'], default='COMPLETA')
    roi_x_min = serializers.FloatField(min_value=0.0, max_value=1.0)
    roi_y_min = serializers.FloatField(min_value=0.0, max_value=1.0)
    roi_x_max = serializers.FloatField(min_value=0.0, max_value=1.0)
    roi_y_max = serializers.FloatField(min_value=0.0, max_value=1.0)

    def validate(self, attrs):
        if attrs['roi_x_max'] - attrs['roi_x_min'] < LADO_MINIMO:
            raise serializers.ValidationError('Una zona es demasiado angosta (mínimo 2% del ancho).')
        if attrs['roi_y_max'] - attrs['roi_y_min'] < LADO_MINIMO:
            raise serializers.ValidationError('Una zona es demasiado baja (mínimo 2% del alto).')
        return attrs


class PlanogramaBorradorInputSerializer(serializers.Serializer):
    umbral_apertura_snapshots = serializers.IntegerField(min_value=1, max_value=60, default=3)
    umbral_cierre_snapshots = serializers.IntegerField(min_value=1, max_value=60, default=2)
    slots = SlotEditorInputSerializer(many=True, allow_empty=True, max_length=60)
