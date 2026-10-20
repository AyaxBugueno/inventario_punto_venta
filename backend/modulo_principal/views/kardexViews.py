from rest_framework import viewsets, filters
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.permissions import AllowAny, IsAuthenticated

from modulo_principal.utils.pagination import EstándarPagination
from modulo_principal.models.kardex import MovimientoKardex
from modulo_principal.serializers import MovimientoKardexSerializer
from modulo_principal.services.kardexservices.kardexservices import KardexService
from modulo_principal.utils.permissions import EsAdministrador, EsVendedorOAdmin


class MovimientoKardexViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsAuthenticated]

    
    serializer_class = MovimientoKardexSerializer
    pagination_class = EstándarPagination
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = {
        'producto': ['exact'],
        'tipo_movimiento': ['exact'],
        'fecha': ['gte', 'lte'],
        'usuario': ['exact'],
    }
    ordering_fields = ['fecha']
    ordering = ['-fecha']


    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            # Solo los administradores pueden crear, editar o borrar categorías
            permission_classes = [IsAuthenticated, EsAdministrador]
        else:
            # Ambos roles pueden listar (list) o ver un producto específico (retrieve)
            permission_classes = [IsAuthenticated, EsVendedorOAdmin]
            
        return [permission() for permission in permission_classes]

    def get_queryset(self):
        return KardexService.listar_movimientos()
