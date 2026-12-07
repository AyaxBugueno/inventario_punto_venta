from django.http import HttpResponse
from django.utils import timezone
from django.db.models import Sum
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from modulo_principal.utils.permissions import EsJefaturaOAdmin

from . import frames, planogramas
from .models import Gondola, AlertaVisual, MetricaQuiebre, Planograma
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


class VisionEvidenciaView(APIView):
    """
    Captura exacta del análisis que abrió una o más alertas.
    POST /api/vision/evidencia/   multipart: gondola_codigo, alerta_ids ("12,13"), frame (JPEG)
    """
    authentication_classes = []
    permission_classes = [TieneClaveDispositivo]
    parser_classes = [MultiPartParser]

    def post(self, request):
        codigo = (request.data.get('gondola_codigo') or '').strip()
        archivo = request.FILES.get('frame')
        try:
            ids = [int(x) for x in str(request.data.get('alerta_ids', '')).split(',') if x.strip()]
        except ValueError:
            return Response({'detail': 'alerta_ids inválido.'}, status=status.HTTP_400_BAD_REQUEST)
        if not codigo or archivo is None or not ids:
            return Response({'detail': 'Se requiere gondola_codigo, alerta_ids y frame.'}, status=status.HTTP_400_BAD_REQUEST)
        if archivo.size > MAX_FRAME_BYTES:
            return Response({'detail': 'Frame demasiado grande.'}, status=status.HTTP_400_BAD_REQUEST)
        jpeg = archivo.read()
        if not jpeg.startswith(b'\xff\xd8\xff'):
            return Response({'detail': 'El frame debe ser un JPEG.'}, status=status.HTTP_400_BAD_REQUEST)

        alertas = AlertaVisual.objects.filter(pk__in=ids, gondola__codigo=codigo)
        ahora = timezone.now()
        for alerta in alertas:
            frames.guardar_evidencia_bytes(alerta.pk, jpeg)
        alertas.update(evidencia_en=ahora)
        return Response({'ok': True, 'guardadas': alertas.count()}, status=status.HTTP_201_CREATED)


class GondolaViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Gondola.objects.select_related('categoria').all()
    serializer_class = GondolaMonitorSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None  # pocas góndolas por sucursal: se devuelven todas

    ACCIONES_SOLO_ADMIN = ('planograma_editor', 'publicar_planograma')

    def get_permissions(self):
        # Ver góndolas y frames: cualquier usuario autenticado.
        # Editar y publicar planogramas: Jefatura de sala o Administración.
        if self.action in self.ACCIONES_SOLO_ADMIN:
            return [IsAuthenticated(), EsJefaturaOAdmin()]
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
                apertura, cierre = datos['umbral_apertura_snapshots'], datos['umbral_cierre_snapshots']
                if not request.user.es_administrador:
                    # La sensibilidad de las alertas es un ajuste técnico: solo la cambia TI
                    actual = Planograma.objects.filter(gondola=gondola, estado='BORRADOR').first()
                    if actual:
                        apertura, cierre = actual.umbral_apertura_snapshots, actual.umbral_cierre_snapshots
                planogramas.guardar_borrador(
                    gondola.pk,
                    apertura,
                    cierre,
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
        # "Lo traje al frente" (había producto atrás) o "Repuse / ordené" (corrección normal)
        alerta.resultado = 'FRENTEADO' if request.data.get('resultado') == 'FRENTEADO' else 'CORREGIDO'
        alerta.save(update_fields=['estado', 'resuelta_en', 'resuelta_por', 'resultado'])
        if alerta.tipo in ['QUIEBRE', 'QUIEBRE_PARCIAL']:
            EstimadorPerdidasService.consolidar_metrica_alerta(alerta)
        return Response(AlertaVisualSerializer(alerta).data)

    @action(detail=True, methods=['post'])
    def descartar(self, request, pk=None):
        alerta = self.get_object()
        motivo = request.data.get('motivo', 'Falso positivo (el producto sí estaba)')
        alerta.estado = 'DESCARTADA'
        alerta.resuelta_en = timezone.now()
        alerta.resuelta_por = request.user
        alerta.motivo_descarte = motivo
        # Un descarte es un falso positivo del modelo, salvo que el motivo sea operativo
        operativo = any(p in motivo.lower() for p in ('planograma', 'retirado'))
        alerta.resultado = '' if operativo else 'FALSO_POSITIVO'
        alerta.save(update_fields=['estado', 'resuelta_en', 'resuelta_por', 'motivo_descarte', 'resultado'])
        return Response(AlertaVisualSerializer(alerta).data)

    @action(detail=True, methods=['post'], url_path='sin-stock')
    def sin_stock(self, request, pk=None):
        """
        El reponedor no encontró producto en bodega. La alerta sigue abierta (el quiebre existe),
        pero sale de la cola de reposición y queda a la vista de la jefatura para avisar a compras.
        Se cierra sola cuando la góndola vuelve a estar correcta.
        """
        alerta = self.get_object()
        if alerta.estado not in ('PENDIENTE', 'EN_REPOSICION'):
            return Response({'detail': 'La alerta ya está cerrada.'}, status=status.HTTP_400_BAD_REQUEST)
        alerta.sin_stock_en = timezone.now()
        alerta.resultado = 'SIN_STOCK'
        alerta.tomada_por = alerta.tomada_por or request.user
        alerta.tomada_en = alerta.tomada_en or alerta.sin_stock_en
        alerta.estado = 'EN_REPOSICION'
        alerta.save(update_fields=['sin_stock_en', 'resultado', 'tomada_por', 'tomada_en', 'estado'])
        return Response(AlertaVisualSerializer(alerta).data)

    @action(detail=False, methods=['post'])
    def reportar(self, request):
        """
        Falso negativo: una persona encontró un problema que el sistema no alertó.
        POST /api/alertas/reportar/  {gondola, nivel, posicion, tipo, corregido}
        """
        from .models import PlanogramaSlot
        try:
            slot = PlanogramaSlot.objects.select_related('planograma__gondola', 'producto_esperado').get(
                planograma__gondola_id=int(request.data.get('gondola')), planograma__estado='VIGENTE',
                nivel=int(request.data.get('nivel')), posicion=int(request.data.get('posicion')))
        except (TypeError, ValueError, PlanogramaSlot.DoesNotExist):
            return Response({'detail': 'No encontramos esa zona en el planograma vigente.'}, status=status.HTTP_400_BAD_REQUEST)
        tipo = request.data.get('tipo')
        if tipo not in dict(AlertaVisual.TIPOS):
            return Response({'detail': 'Tipo de problema inválido.'}, status=status.HTTP_400_BAD_REQUEST)
        corregido = str(request.data.get('corregido', 'true')).lower() in ('1', 'true', 'si', 'sí')
        if not corregido and AlertaVisual.objects.filter(slot=slot, tipo=tipo, estado__in=['PENDIENTE', 'EN_REPOSICION']).exists():
            return Response({'detail': 'Ya hay una alerta abierta para esa zona y ese problema.'}, status=status.HTTP_400_BAD_REQUEST)
        ahora = timezone.now()
        alerta = AlertaVisual.objects.create(
            gondola=slot.planograma.gondola, slot=slot, producto=slot.producto_esperado, tipo=tipo,
            accion_sugerida='REPONER' if tipo.startswith('QUIEBRE') else 'ORDENAR',
            origen='MANUAL', resultado='FALSO_NEGATIVO',
            estado='RESUELTA' if corregido else 'EN_REPOSICION',
            tomada_por=request.user, tomada_en=ahora,
            resuelta_por=request.user if corregido else None, resuelta_en=ahora if corregido else None,
        )
        return Response(AlertaVisualSerializer(alerta).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'])
    def evidencia(self, request, pk=None):
        """Captura congelada que confirmó la alerta. GET /api/alertas/<id>/evidencia/"""
        alerta = self.get_object()
        jpeg = frames.leer_evidencia(alerta.pk)
        if jpeg is None:
            return Response({'detail': 'Esta alerta no tiene captura guardada.'}, status=status.HTTP_404_NOT_FOUND)
        respuesta = HttpResponse(jpeg, content_type='image/jpeg')
        respuesta['Cache-Control'] = 'private, max-age=86400'
        return respuesta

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