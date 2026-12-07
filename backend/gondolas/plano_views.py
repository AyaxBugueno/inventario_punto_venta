from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from modulo_principal.utils.permissions import EsAdministrador
from . import criticidad
from .models import AlertaVisual, SlotEstado, alertas_para
from .models_plano import PlanoTienda, UbicacionGondola

ABIERTAS = ['PENDIENTE', 'EN_REPOSICION']
SEGUNDOS_SIN_SENAL = 10


def _alertas_priorizadas(gondola_ids=None, usuario=None):
    qs = AlertaVisual.objects.filter(estado__in=ABIERTAS).select_related(
        'gondola', 'slot', 'producto', 'producto__marca', 'metrica', 'tomada_por')
    if usuario is not None:
        qs = alertas_para(usuario, qs)
    if gondola_ids is not None:
        qs = qs.filter(gondola_id__in=gondola_ids)
    ahora = timezone.now()
    filas = []
    for a in qs:
        filas.append({
            'id': a.id, 'gondola': a.gondola_id, 'gondola_codigo': a.gondola.codigo,
            'gondola_nombre': a.gondola.nombre, 'nivel_slot': a.slot.nivel,
            'posicion_slot': a.slot.posicion, 'visibilidad': a.slot.visibilidad, 'producto_nombre': a.producto.nombre,
            'marca': a.producto.marca.nombre if a.producto.marca_id else None,
            'tipo': a.tipo, 'estado': a.estado, 'accion_sugerida': a.accion_sugerida,
            'detectada_en': a.detectada_en, 'tomada_en': a.tomada_en,
            'evidencia_en': a.evidencia_en, 'sin_stock_en': a.sin_stock_en, 'origen': a.origen,
            'tomada_por': a.tomada_por_id,
            'tomada_por_nombre': (a.tomada_por.get_full_name() or a.tomada_por.username) if a.tomada_por else None,
            **criticidad.evaluar(a, ahora),
        })
    filas.sort(key=lambda f: f['puntaje'], reverse=True)
    return filas


class AlertasPriorizadasView(APIView):
    """GET /api/alertas/priorizadas/  -> alertas abiertas, la más crítica primero."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        # Cada reponedor recibe solo su zona (internos) o sus marcas (externos)
        return Response(_alertas_priorizadas(usuario=request.user))


class PlanoView(APIView):
    """GET /api/plano/  -> plano + góndolas con su peor estado y criticidad máxima."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        plano = PlanoTienda.objects.first()
        if plano is None:
            return Response({'plano': None, 'gondolas': []})

        ubicaciones = list(plano.ubicaciones.select_related('gondola'))
        ids = [u.gondola_id for u in ubicaciones]

        peor = {}
        filas = SlotEstado.objects.filter(
            slot__planograma__estado='VIGENTE', slot__planograma__gondola_id__in=ids
        ).values_list('slot__planograma__gondola_id', 'estado_actual')
        for gid, est in filas:
            if criticidad.SEVERIDAD_ESTADO.get(est, 0) >= criticidad.SEVERIDAD_ESTADO.get(peor.get(gid, 'OK'), 0):
                peor[gid] = est

        resumen = {}
        for a in _alertas_priorizadas(ids):
            r = resumen.setdefault(a['gondola'], {'n': 0, 'p': 0.0, 'nivel': 'BAJA'})
            r['n'] += 1
            if a['puntaje'] > r['p']:
                r['p'], r['nivel'] = a['puntaje'], a['nivel_criticidad']

        ahora = timezone.now()
        gondolas = []
        for u in ubicaciones:
            g = u.gondola
            r = resumen.get(g.id)
            gondolas.append({
                'id': g.id, 'codigo': g.codigo, 'nombre': g.nombre,
                'x': u.x, 'y': u.y, 'ancho': u.ancho, 'alto': u.alto, 'simulada': u.simulada,
                'estado_peor': peor.get(g.id, 'OK'),
                'alertas_activas': r['n'] if r else 0,
                'puntaje_max': r['p'] if r else 0,
                'nivel_max': r['nivel'] if r else None,
                'con_senal': bool(g.ultimo_latido and (ahora - g.ultimo_latido).total_seconds() < SEGUNDOS_SIN_SENAL),
            })
        return Response({
            'plano': {'id': plano.id, 'nombre': plano.nombre, 'ancho_m': plano.ancho_m, 'alto_m': plano.alto_m},
            'gondolas': gondolas,
        })


class PlanoUbicacionesView(APIView):
    """PUT /api/plano/ubicaciones/  (solo ADMIN)  body: [{gondola, x, y, ancho, alto}, ...]"""
    permission_classes = [IsAuthenticated, EsAdministrador]
    LADO_MINIMO = 0.02

    def put(self, request):
        items = request.data
        if not isinstance(items, list):
            return Response({'detail': 'Se esperaba una lista de ubicaciones.'}, status=400)
        try:
            limpios = []
            for it in items:
                ancho, alto = float(it['ancho']), float(it['alto'])
                x, y = float(it['x']), float(it['y'])
                if ancho < self.LADO_MINIMO or alto < self.LADO_MINIMO:
                    raise ValueError('Una góndola es demasiado pequeña.')
                if not (0 <= x <= 1 - ancho and 0 <= y <= 1 - alto):
                    raise ValueError('Una góndola queda fuera del plano.')
                limpios.append((int(it['gondola']), x, y, ancho, alto))
        except (KeyError, TypeError, ValueError) as e:
            return Response({'detail': f'Datos inválidos: {e}'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            for gid, x, y, ancho, alto in limpios:
                UbicacionGondola.objects.filter(gondola_id=gid).update(x=x, y=y, ancho=ancho, alto=alto)
        return Response({'ok': True, 'actualizadas': len(limpios)})
