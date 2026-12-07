from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    GondolaViewSet, AlertaVisualViewSet,
    VisionSnapshotIngestaView, VisionFrameIngestaView, VisionEvidenciaView,
)
from .plano_views import PlanoView, PlanoUbicacionesView, AlertasPriorizadasView
from .indicadores import IndicadoresView, AlertasHistorialView
from .equipo_views import EquipoView, EquipoDetalleView, MiAsignacionView, MarcasView

router = DefaultRouter()
router.register(r'gondolas', GondolaViewSet, basename='gondolas')
router.register(r'alertas', AlertaVisualViewSet, basename='alertas')

urlpatterns = [
    path('vision/snapshots/', VisionSnapshotIngestaView.as_view(), name='vision-snapshots'),
    path('vision/frame/', VisionFrameIngestaView.as_view(), name='vision-frame'),
    path('vision/evidencia/', VisionEvidenciaView.as_view(), name='vision-evidencia'),
    path('plano/', PlanoView.as_view()), path('plano/ubicaciones/', PlanoUbicacionesView.as_view()), path('alertas/priorizadas/', AlertasPriorizadasView.as_view()),
    path('alertas/historial/', AlertasHistorialView.as_view()),
    path('indicadores/', IndicadoresView.as_view()),
    path('equipo/', EquipoView.as_view()),
    path('equipo/yo/', MiAsignacionView.as_view()),
    path('equipo/<int:pk>/', EquipoDetalleView.as_view()),
    path('marcas/', MarcasView.as_view()),
    path('', include(router.urls)),

]