from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    GondolaViewSet, AlertaVisualViewSet,
    VisionSnapshotIngestaView, VisionFrameIngestaView,
)

router = DefaultRouter()
router.register(r'gondolas', GondolaViewSet, basename='gondolas')
router.register(r'alertas', AlertaVisualViewSet, basename='alertas')

urlpatterns = [
    path('vision/snapshots/', VisionSnapshotIngestaView.as_view(), name='vision-snapshots'),
    path('vision/frame/', VisionFrameIngestaView.as_view(), name='vision-frame'),
    path('', include(router.urls)),
]