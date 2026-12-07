"""
Equipo de reposición: a quién le corresponde cada alerta.
  - Personal interno: góndolas de su zona de trabajo.
  - Reponedor externo (mercaderista): marcas que repone, estén donde estén.
"""
from django.contrib.auth import get_user_model
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from modulo_principal.models import Marca
from modulo_principal.utils.permissions import EsJefaturaOAdmin
from .models import AlertaVisual, AsignacionReponedor, Gondola, alertas_para

ROLES_REPOSICION = ('REPONEDOR', 'VENDEDOR')


def _asignacion(usuario):
    return AsignacionReponedor.objects.filter(usuario=usuario).prefetch_related('gondolas', 'marcas').first()


def _fila(usuario):
    a = _asignacion(usuario)
    abiertas = alertas_para(usuario, AlertaVisual.objects.filter(estado__in=['PENDIENTE', 'EN_REPOSICION']))
    return {
        'id': usuario.id,
        'username': usuario.username,
        'nombre': usuario.get_full_name() or usuario.username,
        'tipo': a.tipo if a else 'INTERNO',
        'empresa': a.empresa if a else '',
        'gondolas': [{'id': g.id, 'codigo': g.codigo, 'nombre': g.nombre} for g in a.gondolas.all()] if a else [],
        'marcas': [{'id': m.id, 'nombre': m.nombre} for m in a.marcas.all()] if a else [],
        'alertas_abiertas': abiertas.count(),
    }


class AsignacionInputSerializer(serializers.Serializer):
    tipo = serializers.ChoiceField(choices=['INTERNO', 'EXTERNO'])
    empresa = serializers.CharField(max_length=150, required=False, allow_blank=True, default='')
    gondolas = serializers.PrimaryKeyRelatedField(queryset=Gondola.objects.all(), many=True, required=False)
    marcas = serializers.PrimaryKeyRelatedField(queryset=Marca.objects.all(), many=True, required=False)


class EquipoView(APIView):
    """GET /api/equipo/  -> reponedores con su zona o sus marcas (jefatura y TI)."""
    permission_classes = [IsAuthenticated, EsJefaturaOAdmin]

    def get(self, request):
        usuarios = get_user_model().objects.filter(rol__in=ROLES_REPOSICION, is_active=True).order_by('first_name', 'username')
        return Response([_fila(u) for u in usuarios])


class EquipoDetalleView(APIView):
    """PUT /api/equipo/<id>/  {tipo, empresa, gondolas:[ids], marcas:[ids]}"""
    permission_classes = [IsAuthenticated, EsJefaturaOAdmin]

    def put(self, request, pk):
        usuario = get_user_model().objects.filter(pk=pk, rol__in=ROLES_REPOSICION).first()
        if usuario is None:
            return Response({'detail': 'Reponedor no encontrado.'}, status=status.HTTP_404_NOT_FOUND)
        entrada = AsignacionInputSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        d = entrada.validated_data
        a, _ = AsignacionReponedor.objects.get_or_create(usuario=usuario)
        a.tipo = d['tipo']
        a.empresa = d.get('empresa', '') if d['tipo'] == 'EXTERNO' else ''
        a.save()
        # Un interno trabaja por góndolas y un externo por marcas: se limpia lo que no corresponde
        a.gondolas.set(d.get('gondolas', []) if d['tipo'] == 'INTERNO' else [])
        a.marcas.set(d.get('marcas', []) if d['tipo'] == 'EXTERNO' else [])
        return Response(_fila(usuario))


class MiAsignacionView(APIView):
    """GET /api/equipo/yo/  -> lo que le corresponde al usuario conectado."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not getattr(request.user, 'es_reponedor', False):
            return Response({'tipo': None, 'empresa': '', 'gondolas': [], 'marcas': [], 'todas': True})
        f = _fila(request.user)
        f['todas'] = not (f['gondolas'] or f['marcas'])
        return Response(f)


class MarcasView(APIView):
    """GET /api/marcas/  -> marcas del catálogo con su cantidad de productos."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from django.db.models import Count
        marcas = Marca.objects.annotate(productos_count=Count('productos')).order_by('nombre')
        return Response([{'id': m.id, 'nombre': m.nombre, 'proveedor': m.proveedor, 'productos': m.productos_count} for m in marcas])
