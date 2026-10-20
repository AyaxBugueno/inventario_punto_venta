from rest_framework import serializers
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
            'minimo_visible', 'roi_x_min', 'roi_y_min', 'roi_x_max', 'roi_y_max',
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
    metrica_en_vivo = serializers.SerializerMethodField()

    class Meta:
        model = AlertaVisual
        fields = [
            'id', 'gondola', 'gondola_codigo', 'gondola_nombre',
            'slot', 'nivel_slot', 'posicion_slot',
            'producto', 'producto_nombre', 'producto_codigo',
            'tipo', 'estado', 'accion_sugerida',
            'stock_momento_deteccion', 'stock_actual_bodega',
            'detectada_en', 'tomada_en', 'resuelta_en', 'motivo_descarte',
            'metrica_en_vivo'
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

    class Meta:
        model = Gondola
        fields = [
            'id', 'codigo', 'nombre', 'categoria', 'categoria_nombre',
            'ubicacion', 'activa', 'ultimo_latido', 'alertas_activas_count', 'slots'
        ]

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