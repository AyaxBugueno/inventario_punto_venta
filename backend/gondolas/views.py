from django.http import HttpResponse
from django.utils import timezone
from django.db.models import Sum
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from modulo_principal.utils.permissions import EsAdministrador

from . import frames, planogramas
from .models import Gondola, AlertaVisual, MetricaQuiebre
from .permissions import TieneClaveDispositivo
from .serializers import (
    GondolaMonitorSerializer, AlertaVisualSerializer, SnapshotIngestaSerializer,
    PlanogramaEditorSerializer, PlanogramaBorradorInputSerializer,
)
from .services import MotorAlertasVisionService, EstimadorPerdidasService

MAX_FRAME_BYTES = 3 * 1024 * 1024  # 3 MB por frame


class VisionSnapshotIngestaView(APIView):
    """
    Recibe las detecciones del worker YOLO.
    POST /api/vision/snapshots/   (cabecera X-Device-Key)
    """
    authentication_classes = []  # el worker no usa JWT ni cookies
    permission_classes = [TieneClaveDispositivo]

    def post(self, request):
        serializer = SnapshotIngestaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            resultado = MotorAlertasVisionService.procesar_snapshot(
                codigo_gondola=serializer.validated_data['gondola_codigo'],
                detecciones=serializer.validated_data['detections']
            )
            return Response(resultado, status=status.HTTP_200_OK)
        except Gondola.DoesNotExist:
            return Response(
                {'detail': 'Góndola no encontrada o inactiva.'},
                status=status.HTTP_404_NOT_FOUND
            )
        except ValueError as e:
            return Response({'detail': str(e)}, status=status.HTTP_400_BAD_REQUEST)


class VisionFrameIngestaView(APIView):
    """
    Recibe el frame ANOTADO (con las cajas de YOLO) que el worker acaba de analizar.
    POST /api/vision/frame/   multipart: gondola_codigo, video_ms, frame (JPEG)
    """
    authentication_classes = []
    permission_classes = [TieneClaveDispositivo]
    parser_classes = [MultiPartParser]

    def post(self, request):
        codigo = (request.data.get('gondola_codigo') or '').strip()
        archivo = request.FILES.get('frame')
        if not codigo or archivo is None:
            return Response(
                {'detail': 'Se requiere gondola_codigo y el archivo frame.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        if archivo.size > MAX_FRAME_BYTES:
            return Response({'detail': 'Frame demasiado grande.'}, status=status.HTTP_400_BAD_REQUEST)

        jpeg = archivo.read()
        if not jpeg.startswith(b'\xff\xd8\xff'):
            return Response({'detail': 'El frame debe ser un JPEG.'}, status=status.HTTP_400_BAD_REQUEST)
        if not Gondola.objects.filter(codigo=codigo, activa=True).exists():
            return Response({'detail': 'Góndola no encontrada o inactiva.'}, status=status.HTTP_404_NOT_FOUND)

        try:
            video_ms = float(request.data.get('video_ms') or 0)
        except ValueError:
            video_ms = 0.0

        frames.guardar_frame(codigo, jpeg, {
            'video_ms': video_ms,
            'recibido_en': timezone.now().isoformat(),
        })
        return Response({'ok': True}, status=status.HTTP_201_CREATED)


class GondolaViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Gondola.objects.select_related('categoria').all()
    serializer_class = GondolaMonitorSerializer
    permission_classes = [IsAuthenticated]

    ACCIONES_SOLO_ADMIN = ('planograma_editor', 'publicar_planograma')

    def get_permissions(self):
        # Ver góndolas y frames: cualquier usuario autenticado. Editar planogramas: solo ADMIN.
        if self.action in self.ACCIONES_SOLO_ADMIN:
            return [IsAuthenticated(), EsAdministrador()]
        return super().get_permissions()

    @staticmethod
    def _estado_editor(gondola):
        vigente = gondola.planogramas.filter(estado='VIGENTE').first()
        borrador = gondola.planogramas.filter(estado='BORRADOR').first()
        return {
            'gondola': {'id': gondola.id, 'codigo': gondola.codigo, 'nombre': gondola.nombre},
            'vigente': PlanogramaEditorSerializer(planogramas.cargar_planograma(vigente.pk)).data if vigente else None,
            'borrador': PlanogramaEditorSerializer(planogramas.cargar_planograma(borrador.pk)).data if borrador else None,
        }

    @action(detail=True, methods=['get', 'post', 'put', 'delete'], url_path='planograma-editor',
            pagination_class=None)
    def planograma_editor(self, request, pk=None):
        """
        Editor de planograma (solo ADMIN).
          GET    -> {vigente, borrador}
          POST   -> abre el borrador (copia del vigente) o devuelve el existente
          PUT    -> guarda el borrador (reemplaza todas sus zonas)
          DELETE -> descarta el borrador
        """
        gondola = self.get_object()

        if request.method == 'GET':
            return Response(self._estado_editor(gondola))

        try:
            if request.method == 'POST':
                _, creado = planogramas.crear_o_obtener_borrador(gondola.pk)
                return Response(
                    self._estado_editor(gondola),
                    status=status.HTTP_201_CREATED if creado else status.HTTP_200_OK,
                )

            if request.method == 'PUT':
                entrada = PlanogramaBorradorInputSerializer(data=request.data)
                entrada.is_valid(raise_exception=True)
                datos = entrada.validated_data
                planogramas.guardar_borrador(
                    gondola.pk,
                    datos['umbral_apertura_snapshots'],
                    datos['umbral_cierre_snapshots'],
                    [dict(s) for s in datos['slots']],
                )
                return Response(self._estado_editor(gondola))

            planogramas.descartar_borrador(gondola.pk)  # DELETE
            return Response(status=status.HTTP_204_NO_CONTENT)
        except planogramas.PlanogramaError as e:
            return Response({'detail': str(e)}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['post'], url_path='publicar-planograma')
    def publicar_planograma(self, request, pk=None):
        """Publica el borrador como planograma vigente (solo ADMIN)."""
        gondola = self.get_object()
        try:
            publicado, cerradas = planogramas.publicar_borrador(gondola.pk, request.user)
        except planogramas.PlanogramaError as e:
            return Response({'detail': str(e)}, status=status.HTTP_400_BAD_REQUEST)
        respuesta = self._estado_editor(gondola)
        respuesta['version_publicada'] = publicado.version
        respuesta['alertas_cerradas'] = cerradas
        return Response(respuesta)

    @action(detail=True, methods=['get'], url_path='frame_actual')
    def frame_actual(self, request, pk=None):
        """
        Último frame que analizó el worker, ya con las cajas dibujadas.
        GET /api/gondolas/<id>/frame_actual/
        """
        gondola = self.get_object()
        leido = frames.leer_frame(gondola.codigo)
        if leido is None:
            return Response(
                {'detail': 'Todavía no llegan frames del worker para esta góndola.'},
                status=status.HTTP_404_NOT_FOUND
            )
        jpeg, meta = leido
        respuesta = HttpResponse(jpeg, content_type='image/jpeg')
        respuesta['Cache-Control'] = 'no-store'
        respuesta['X-Video-Ms'] = str(meta.get('video_ms', 0))
        respuesta['X-Recibido-En'] = meta.get('recibido_en', '')
        return respuesta


class AlertaVisualViewSet(viewsets.ModelViewSet):
    serializer_class = AlertaVisualSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = AlertaVisual.objects.select_related(
            'gondola', 'slot', 'producto', 'metrica'
        ).all()
        estado = self.request.query_params.get('estado')
        gondola_id = self.request.query_params.get('gondola')
        tipo = self.request.query_params.get('tipo')

        if estado == 'ACTIVAS':
            qs = qs.filter(estado__in=['PENDIENTE', 'EN_REPOSICION'])
        elif estado:
            qs = qs.filter(estado=estado)

        if gondola_id:
            qs = qs.filter(gondola_id=gondola_id)
        if tipo:
            qs = qs.filter(tipo=tipo)

        return qs

    @action(detail=True, methods=['post'])
    def tomar(self, request, pk=None):
        alerta = self.get_object()
        alerta.estado = 'EN_REPOSICION'
        alerta.tomada_en = timezone.now()
        alerta.tomada_por = request.user
        alerta.save(update_fields=['estado', 'tomada_en', 'tomada_por'])
        return Response(AlertaVisualSerializer(alerta).data)

    @action(detail=True, methods=['post'])
    def resolver(self, request, pk=None):
        alerta = self.get_object()
        alerta.estado = 'RESUELTA'
        alerta.resuelta_en = timezone.now()
        alerta.resuelta_por = request.user
        alerta.save(update_fields=['estado', 'resuelta_en', 'resuelta_por'])
        if alerta.tipo in ['QUIEBRE', 'QUIEBRE_PARCIAL']:
            EstimadorPerdidasService.consolidar_metrica_alerta(alerta)
        return Response(AlertaVisualSerializer(alerta).data)

    @action(detail=True, methods=['post'])
    def descartar(self, request, pk=None):
        alerta = self.get_object()
        motivo = request.data.get('motivo', 'Falsa alarma visual')
        alerta.estado = 'DESCARTADA'
        alerta.resuelta_en = timezone.now()
        alerta.resuelta_por = request.user
        alerta.motivo_descarte = motivo
        alerta.save(update_fields=['estado', 'resuelta_en', 'resuelta_por', 'motivo_descarte'])
        return Response(AlertaVisualSerializer(alerta).data)

    @action(detail=False, methods=['get'])
    def resumen_impacto(self, request):
        """
        Retorna los KPIs financieros y operativos en tiempo real para el Dashboard.
        GET /api/alertas/resumen_impacto/
        """
        activas = AlertaVisual.objects.filter(estado__in=['PENDIENTE', 'EN_REPOSICION'])
        for al in activas.filter(tipo__in=['QUIEBRE', 'QUIEBRE_PARCIAL']):
            EstimadorPerdidasService.consolidar_metrica_alerta(al)

        metricas_activas = MetricaQuiebre.objects.filter(
            alerta__estado__in=['PENDIENTE', 'EN_REPOSICION']
        ).aggregate(
            perdida_en_curso=Sum('venta_perdida_pesos'),
            unidades_en_curso=Sum('unidades_perdidas_estimadas')
        )

        hoy_inicio = timezone.localtime(timezone.now()).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        metricas_hoy = MetricaQuiebre.objects.filter(
            alerta__detectada_en__gte=hoy_inicio
        ).exclude(alerta__estado='DESCARTADA').aggregate(
            perdida_acumulada_hoy=Sum('venta_perdida_pesos'),
            unidades_hoy=Sum('unidades_perdidas_estimadas'),
            tiempo_total_quiebre_seg=Sum('duracion_segundos')
        )

        return Response({
            'alertas_pendientes': activas.filter(estado='PENDIENTE').count(),
            'alertas_en_reposicion': activas.filter(estado='EN_REPOSICION').count(),
            'quiebres_con_stock_bodega': activas.filter(accion_sugerida='REPONER').count(),
            'quiebres_sin_stock_tienda': activas.filter(accion_sugerida='SIN_EXISTENCIAS').count(),
            'perdida_en_curso_pesos': metricas_activas['perdida_en_curso'] or 0,
            'perdida_acumulada_hoy_pesos': metricas_hoy['perdida_acumulada_hoy'] or 0,
            'unidades_perdidas_hoy': round(metricas_hoy['unidades_hoy'] or 0.0, 2),
            'minutos_totales_quiebre_hoy': round((metricas_hoy['tiempo_total_quiebre_seg'] or 0) / 60.0, 1),
        })