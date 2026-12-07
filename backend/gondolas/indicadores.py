"""
Indicadores de gestión del monitor de góndolas (RF-12, RF-16).

    GET /api/indicadores/?dias=7          -> KPI del periodo + series para gráficos
    GET /api/alertas/historial/?dias=7    -> alertas cerradas (resueltas o descartadas)

Todo se calcula con datos propios del monitor (planogramas, estados de zona y alertas):
no se lee el ERP ni el POS.
"""
from collections import Counter, defaultdict
from datetime import timedelta

from django.db.models import Sum
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import AlertaVisual, Gondola, MetricaQuiebre, SlotEstado

ABIERTAS = ('PENDIENTE', 'EN_REPOSICION')
DIAS_PERMITIDOS = (1, 7, 30, 90, 365)


def _dias(request, por_defecto=7):
    try:
        d = int(request.query_params.get('dias', por_defecto))
    except (TypeError, ValueError):
        d = por_defecto
    return d if d in DIAS_PERMITIDOS else por_defecto


def _inicio_periodo(dias):
    hoy = timezone.localtime(timezone.now()).replace(hour=0, minute=0, second=0, microsecond=0)
    return hoy - timedelta(days=dias - 1)


def _promedio_minutos(deltas):
    deltas = [d.total_seconds() / 60 for d in deltas if d is not None and d.total_seconds() >= 0]
    return round(sum(deltas) / len(deltas), 1) if deltas else None


def estado_actual_gondolas():
    """OSA y cumplimiento de planograma con el estado vivo de las zonas vigentes."""
    estados = list(SlotEstado.objects.filter(
        slot__planograma__estado='VIGENTE', slot__planograma__gondola__activa=True,
    ).values_list('estado_actual', flat=True))
    total = len(estados)
    c = Counter(estados)
    con_producto = total - c.get('QUIEBRE', 0)
    return {
        'zonas_monitoreadas': total,
        'osa_pct': round(100 * con_producto / total, 1) if total else None,
        'cumplimiento_planograma_pct': round(100 * c.get('OK', 0) / total, 1) if total else None,
        'zonas_por_estado': dict(c),
    }


class IndicadoresView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        dias = _dias(request)
        desde = _inicio_periodo(dias)
        ahora = timezone.now()

        qs = AlertaVisual.objects.filter(detectada_en__gte=desde)
        origen = request.query_params.get('origen', 'todos')
        if origen == 'reales':
            qs = qs.filter(simulada=False)
        elif origen == 'simulados':
            qs = qs.filter(simulada=True)
        alertas = list(qs.select_related('gondola', 'producto', 'slot'))
        generadas = len(alertas)
        resueltas = [a for a in alertas if a.estado == 'RESUELTA']
        descartadas = [a for a in alertas if a.estado == 'DESCARTADA']
        abiertas_periodo = [a for a in alertas if a.estado in ABIERTAS]
        validas = generadas - len(descartadas)
        # Atendida = la tomó o la cerró una persona (no cuenta el cierre automático por la cámara)
        atendidas = [a for a in resueltas if a.tomada_en or a.resuelta_por_id]

        # El tiempo de resolución mide al equipo: no cuenta las que esperaban stock de bodega
        mttr = _promedio_minutos(a.resuelta_en - a.detectada_en for a in resueltas
                                 if a.resuelta_en and a.resultado != 'SIN_STOCK' and a.origen == 'SISTEMA')
        reaccion = _promedio_minutos(a.tomada_en - a.detectada_en for a in alertas if a.tomada_en and a.origen == 'SISTEMA')

        tiempo_quiebre = MetricaQuiebre.objects.filter(
            alerta__in=qs.filter(tipo__in=['QUIEBRE', 'QUIEBRE_PARCIAL']).exclude(estado='DESCARTADA')
        ).aggregate(s=Sum('duracion_segundos'))['s'] or 0

        # Calidad de la detección, con la retroalimentación del personal
        del_sistema = [a for a in alertas if a.origen == 'SISTEMA']
        fp = sum(1 for a in del_sistema if a.resultado == 'FALSO_POSITIVO'
                 or (a.estado == 'DESCARTADA' and not a.resultado
                     and not any(k in a.motivo_descarte.lower() for k in ('planograma', 'retirado'))))
        fn = sum(1 for a in alertas if a.origen == 'MANUAL')
        vp = len(del_sistema) - fp
        sin_stock = sum(1 for a in alertas if a.resultado == 'SIN_STOCK')

        # Quiebres de exhibición corregidos por una persona: ¿bastó con traer el producto al
        # frente (producto hundido) o hubo que reponer? Se separa por lo que ve la cámara.
        def _frenteo(vis):
            q = [a for a in alertas if a.tipo in ('QUIEBRE', 'QUIEBRE_PARCIAL')
                 and a.resultado in ('FRENTEADO', 'CORREGIDO') and (vis is None or a.slot.visibilidad == vis)]
            f = sum(1 for a in q if a.resultado == 'FRENTEADO')
            return f, len(q), (round(100 * f / len(q), 1) if q else None)
        frenteados, corregidos_q, pct_frenteo = _frenteo(None)
        _, _, pct_frenteo_frontal = _frenteo('FRONTAL')
        _, _, pct_frenteo_completa = _frenteo('COMPLETA')

        # Serie de alertas generadas por tipo; la escala depende del periodo:
        # hoy -> por hora, 7 y 30 días -> por día, 90 días -> por semana, 1 año -> por mes.
        tipos = [t for t, _ in AlertaVisual.TIPOS]
        cubetas = defaultdict(Counter)
        local_desde = timezone.localtime(desde)
        if dias == 1:
            escala = 'hora'
            for a in alertas:
                cubetas[timezone.localtime(a.detectada_en).hour][a.tipo] += 1
            claves = [(h, f'{h:02d}:00') for h in range(24)]
        elif dias == 365:
            escala = 'mes'
            MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
            primer = (local_desde.year, local_desde.month)
            for a in alertas:
                f = timezone.localtime(a.detectada_en)
                cubetas[(f.year - primer[0]) * 12 + f.month - primer[1]][a.tipo] += 1
            claves = []
            for k in range(13):
                y, mth = divmod(primer[1] - 1 + k, 12)
                claves.append((k, f"{MESES[mth]} {str(primer[0] + y)[2:]}"))
        elif dias == 90:
            escala = 'semana'
            for a in alertas:
                cubetas[(timezone.localtime(a.detectada_en) - local_desde).days // 7][a.tipo] += 1
            claves = [(k, (local_desde + timedelta(days=7 * k)).strftime('%d/%m')) for k in range(13)]
        else:
            escala = 'dia'
            for a in alertas:
                cubetas[(timezone.localtime(a.detectada_en).date() - local_desde.date()).days][a.tipo] += 1
            claves = [(k, (local_desde + timedelta(days=k)).strftime('%d/%m')) for k in range(dias)]
        serie = []
        for k, etiqueta in claves:
            fila = {'etiqueta': etiqueta, 'total': sum(cubetas[k].values())}
            fila.update({t: cubetas[k].get(t, 0) for t in tipos})
            serie.append(fila)

        por_tipo = Counter(a.tipo for a in alertas)
        por_gondola = Counter((a.gondola.codigo, a.gondola.nombre) for a in alertas)
        por_producto = Counter(a.producto.nombre for a in alertas if a.tipo in ('QUIEBRE', 'QUIEBRE_PARCIAL'))

        abiertas_ahora = AlertaVisual.objects.filter(estado__in=ABIERTAS)
        gondolas = Gondola.objects.filter(activa=True)
        sin_senal = sum(
            1 for g in gondolas
            if not g.ultimo_latido or (ahora - g.ultimo_latido).total_seconds() > 10
        )

        return Response({
            'periodo_dias': dias,
            'escala': escala,
            'alertas_simuladas': sum(1 for a in alertas if a.simulada),
            'desde': desde.isoformat(),
            'estado_actual': {
                **estado_actual_gondolas(),
                'alertas_pendientes': abiertas_ahora.filter(estado='PENDIENTE').count(),
                'alertas_en_reposicion': abiertas_ahora.filter(estado='EN_REPOSICION', sin_stock_en__isnull=True).count(),
                'esperando_stock': abiertas_ahora.filter(sin_stock_en__isnull=False).count(),
                'gondolas_activas': gondolas.count(),
                'gondolas_sin_senal': sin_senal,
            },
            'periodo': {
                'alertas_generadas': generadas,
                'alertas_resueltas': len(resueltas),
                'alertas_descartadas': len(descartadas),
                'alertas_abiertas': len(abiertas_periodo),
                'alertas_atendidas': len(atendidas),
                'tasa_atencion_pct': round(100 * len(atendidas) / validas, 1) if validas else None,
                'tasa_descarte_pct': round(100 * len(descartadas) / generadas, 1) if generadas else None,
                'mttr_minutos': mttr,
                'tiempo_reaccion_minutos': reaccion,
                'minutos_en_quiebre': round(tiempo_quiebre / 60, 1),
            },
            'calidad': {
                'falsos_positivos': fp,
                'falsos_negativos_reportados': fn,
                'precision_pct': round(100 * vp / (vp + fp), 1) if (vp + fp) else None,
                'cobertura_pct': round(100 * vp / (vp + fn), 1) if (vp + fn) else None,
                'sin_stock_bodega': sin_stock,
                'frenteados': frenteados,
                'quiebres_corregidos': corregidos_q,
                'frenteo_pct': pct_frenteo,
                'frenteo_frontal_pct': pct_frenteo_frontal,
                'frenteo_completa_pct': pct_frenteo_completa,
            },
            'serie': serie,
            'por_tipo': [{'tipo': t, 'etiqueta': e, 'cantidad': por_tipo.get(t, 0)} for t, e in AlertaVisual.TIPOS],
            'top_gondolas': [{'codigo': c, 'nombre': n, 'cantidad': k} for (c, n), k in por_gondola.most_common(5)],
            'top_productos_quiebre': [{'producto': p, 'cantidad': k} for p, k in por_producto.most_common(5)],
        })


class AlertasHistorialView(APIView):
    """Alertas cerradas del periodo (más recientes primero, máximo 300)."""
    permission_classes = [IsAuthenticated]
    LIMITE = 300

    def get(self, request):
        dias = _dias(request)
        qs = AlertaVisual.objects.filter(
            detectada_en__gte=_inicio_periodo(dias), estado__in=('RESUELTA', 'DESCARTADA'),
        ).select_related('gondola', 'slot', 'producto', 'tomada_por', 'resuelta_por')

        tipo = request.query_params.get('tipo')
        estado = request.query_params.get('estado')
        gondola = request.query_params.get('gondola')
        if tipo:
            qs = qs.filter(tipo=tipo)
        if estado in ('RESUELTA', 'DESCARTADA'):
            qs = qs.filter(estado=estado)
        if gondola:
            qs = qs.filter(gondola_id=gondola)

        def nombre(u):
            return (u.get_full_name() or u.username) if u else None

        filas = []
        for a in qs.order_by('-detectada_en')[:self.LIMITE]:
            dur = (a.resuelta_en - a.detectada_en).total_seconds() / 60 if a.resuelta_en else None
            filas.append({
                'id': a.id, 'gondola': a.gondola_id, 'gondola_codigo': a.gondola.codigo,
                'gondola_nombre': a.gondola.nombre, 'nivel_slot': a.slot.nivel,
                'posicion_slot': a.slot.posicion, 'producto_nombre': a.producto.nombre,
                'tipo': a.tipo, 'estado': a.estado, 'detectada_en': a.detectada_en,
                'tomada_en': a.tomada_en, 'resuelta_en': a.resuelta_en,
                'duracion_minutos': round(dur, 1) if dur is not None else None,
                'tomada_por_nombre': nombre(a.tomada_por),
                'resuelta_por_nombre': nombre(a.resuelta_por) or ('Cierre automático' if a.estado == 'RESUELTA' else None),
                'motivo_descarte': a.motivo_descarte,
                'resultado': a.resultado, 'origen': a.origen,
            })
        return Response(filas)
