from datetime import timedelta
from decimal import Decimal
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from modulo_principal.models import Producto
from punto_venta.models import DetalleVenta
from .models import (
    Gondola, Planograma, PlanogramaSlot, ClaseDeteccion,
    SlotEstado, AlertaVisual, MetricaQuiebre, PerfilVentaProducto
)


class EstimadorPerdidasService:
    """
    Calcula las pérdidas económicas por quiebre de stock integrando la tasa
    de rotación horaria del producto (según día de la semana y hora).
    """

    @staticmethod
    def obtener_tasa_horaria(producto: Producto, dia_semana: int, hora: int) -> float:
        perfil = PerfilVentaProducto.objects.filter(
            producto=producto,
            dia_semana=dia_semana,
            hora=hora
        ).first()

        if perfil and perfil.unidades_hora_promedio > 0:
            return perfil.unidades_hora_promedio

        # Fallback automático: promedio general si no hay fila para esa hora específica
        promedio_general = PerfilVentaProducto.objects.filter(producto=producto).aggregate(
            total=Sum('unidades_hora_promedio')
        )['total']
        if promedio_general:
            return round(promedio_general / 24.0, 3)

        return 0.5  # Tasa mínima base por defecto para demostración

    @classmethod
    def calcular_perdida_intervalo(cls, producto: Producto, inicio, fin) -> dict:
        if fin <= inicio:
            return {
                'duracion_segundos': 0,
                'tasa_promedio_aplicada': 0.0,
                'unidades_perdidas': 0.0,
                'venta_perdida_pesos': Decimal('0.00'),
            }

        unidades_totales = 0.0
        cursor = inicio
        tasas_usadas = []

        while cursor < fin:
            local_dt = timezone.localtime(cursor)
            siguiente_hora = (local_dt + timedelta(hours=1)).replace(
                minute=0, second=0, microsecond=0
            )
            fin_tramo = min(fin, siguiente_hora)
            fraccion_hora = (fin_tramo - cursor).total_seconds() / 3600.0

            tasa_hora = cls.obtener_tasa_horaria(
                producto=producto,
                dia_semana=local_dt.weekday(),
                hora=local_dt.hour
            )
            tasas_usadas.append(tasa_hora)
            unidades_totales += tasa_hora * fraccion_hora
            cursor = fin_tramo

        duracion_seg = int((fin - inicio).total_seconds())
        tasa_media = sum(tasas_usadas) / len(tasas_usadas) if tasas_usadas else 0.0
        monto_perdido = Decimal(str(round(unidades_totales * float(producto.precio_venta), 2)))

        return {
            'duracion_segundos': duracion_seg,
            'tasa_promedio_aplicada': round(tasa_media, 3),
            'unidades_perdidas': round(unidades_totales, 3),
            'venta_perdida_pesos': monto_perdido,
        }

    @classmethod
    def consolidar_metrica_alerta(cls, alerta: AlertaVisual) -> MetricaQuiebre:
        fin = alerta.resuelta_en or timezone.now()
        factor = 1.0 if alerta.tipo == 'QUIEBRE' else 0.35  # Quiebre parcial penaliza 35%
        datos = cls.calcular_perdida_intervalo(alerta.producto, alerta.detectada_en, fin)

        unidades_ajustadas = round(datos['unidades_perdidas'] * factor, 3)
        monto_ajustado = Decimal(str(round(float(datos['venta_perdida_pesos']) * factor, 2)))

        metrica, _ = MetricaQuiebre.objects.update_or_create(
            alerta=alerta,
            defaults={
                'duracion_segundos': datos['duracion_segundos'],
                'tasa_venta_hora_aplicada': datos['tasa_promedio_aplicada'],
                'unidades_perdidas_estimadas': unidades_ajustadas,
                'venta_perdida_pesos': monto_ajustado,
            }
        )
        return metrica

    @staticmethod
    def recalcular_perfiles_desde_pos(dias_historia: int = 90):
        """
        Extrae las ventas reales/simuladas de punto_venta.DetalleVenta y
        construye la matriz horaria en PerfilVentaProducto.
        """
        desde = timezone.now() - timedelta(days=dias_historia)
        detalles = DetalleVenta.objects.filter(
            venta__estado='COMPLETADA',
            venta__fecha__gte=desde
        ).select_related('venta', 'producto')

        acumulador = {}
        dias_unicos = set()

        for det in detalles:
            fecha_local = timezone.localtime(det.venta.fecha)
            dia_sem = fecha_local.weekday()
            hora = fecha_local.hour
            dias_unicos.add((dia_sem, fecha_local.date()))

            clave = (det.producto_id, dia_sem, hora)
            acumulador[clave] = acumulador.get(clave, 0) + det.cantidad

        conteo_dias_por_semana = {}
        for dia_sem, _ in dias_unicos:
            conteo_dias_por_semana[dia_sem] = conteo_dias_por_semana.get(dia_sem, 0) + 1

        creados = 0
        for (prod_id, dia_sem, hora), total_unidades in acumulador.items():
            n_dias = max(conteo_dias_por_semana.get(dia_sem, 1), 1)
            promedio = round(total_unidades / float(n_dias), 3)
            PerfilVentaProducto.objects.update_or_create(
                producto_id=prod_id,
                dia_semana=dia_sem,
                hora=hora,
                defaults={
                    'unidades_hora_promedio': promedio,
                    'muestras_dias': n_dias
                }
            )
            creados += 1
        return creados


class MotorAlertasVisionService:
    """
    Procesa cada snapshot enviado por el Worker de YOLO, evalúa el cumplimiento
    del planograma vigente y gestiona el ciclo de vida de AlertaVisual.
    """

    @classmethod
    @transaction.atomic
    def procesar_snapshot(cls, codigo_gondola: str, detecciones: list) -> dict:
        gondola = Gondola.objects.select_for_update().get(codigo=codigo_gondola, activa=True)
        gondola.ultimo_latido = timezone.now()
        gondola.save(update_fields=['ultimo_latido'])

        planograma = gondola.planogramas.filter(estado='VIGENTE').first()
        if not planograma:
            raise ValueError(f"La góndola {codigo_gondola} no tiene un planograma VIGENTE.")

        mapa_clases = {
            c.nombre_clase_yolo: c
            for c in ClaseDeteccion.objects.select_related('producto').all()
        }

        slots = list(planograma.slots.select_related('producto_esperado').all())
        detecciones_por_slot = {slot.id: [] for slot in slots}

        # 1. Asignar cada bounding box al slot cuyo ROI contiene su centro (cx, cy)
        for det in detecciones:
            nombre_clase = det.get('class_name')
            confianza = float(det.get('confidence', 0.0))
            if confianza < 0.25 or nombre_clase not in mapa_clases:
                continue

            cx = float(det.get('cx', 0.0))
            cy = float(det.get('cy', 0.0))
            clase_obj = mapa_clases[nombre_clase]

            candidatos = [s for s in slots if s.contiene_punto(cx, cy)]
            if candidatos:
                slot = min(
                    candidatos,
                    key=lambda s: ((s.roi_x_min + s.roi_x_max) / 2 - cx) ** 2
                                  + ((s.roi_y_min + s.roi_y_max) / 2 - cy) ** 2,
                )
                detecciones_por_slot[slot.id].append(clase_obj)

        resumen_slots = []
        alertas_nuevas_ids = []
        alertas_abiertas_ahora = 0
        alertas_resueltas_ahora = 0

        # 2. Evaluar el estado de cada slot del planograma
        for slot in slots:
            clases_en_slot = detecciones_por_slot[slot.id]
            estado_detectado, facing_ok = cls._evaluar_regla_slot(slot, clases_en_slot)

            estado_vivo, _ = SlotEstado.objects.get_or_create(slot=slot)
            estado_vivo.facing_detectado = facing_ok

            if estado_detectado == 'OK':
                estado_vivo.snapshots_ok += 1
                estado_vivo.snapshots_candidato = 0
                estado_vivo.estado_candidato = 'OK'

                if estado_vivo.snapshots_ok >= planograma.umbral_cierre_snapshots:
                    estado_vivo.estado_actual = 'OK'
                    resueltas = cls._resolver_alertas_de_slot(slot)
                    alertas_resueltas_ahora += resueltas
            else:
                estado_vivo.snapshots_ok = 0
                if estado_vivo.estado_candidato == estado_detectado:
                    estado_vivo.snapshots_candidato += 1
                else:
                    estado_vivo.estado_candidato = estado_detectado
                    estado_vivo.snapshots_candidato = 1

                if estado_vivo.snapshots_candidato >= planograma.umbral_apertura_snapshots:
                    estado_vivo.estado_actual = estado_detectado
                    nueva = cls._abrir_o_actualizar_alerta(gondola, slot, estado_detectado)
                    if nueva:
                        alertas_abiertas_ahora += 1
                        alertas_nuevas_ids.append(nueva)

            estado_vivo.save()
            resumen_slots.append({
                'slot_id': slot.id,
                'nivel': slot.nivel,
                'posicion': slot.posicion,
                'producto': slot.producto_esperado.nombre,
                'facing_esperado': slot.facing_esperado,
                'facing_detectado': facing_ok,
                'estado_actual': estado_vivo.estado_actual,
            })

        return {
            'gondola': gondola.codigo,
            'timestamp': gondola.ultimo_latido,
            'alertas_abiertas_en_ciclo': alertas_abiertas_ahora,
            'alertas_resueltas_en_ciclo': alertas_resueltas_ahora,
            # el worker sube la captura exacta de este análisis para estas alertas
            'alertas_nuevas_ids': alertas_nuevas_ids,
            'slots': resumen_slots,
        }

    @staticmethod
    def _evaluar_regla_slot(slot: PlanogramaSlot, clases_detectadas: list) -> tuple:
        """
        Determina el estado visual de un slot según lo que YOLO encontró en su ROI:
        - Si no hay productos esperados y hay otro SKU -> MAL_UBICADO
        - Si hay etiquetas 'desordenado' -> DESORDEN
        - Si hay 0 unidades del producto esperado -> QUIEBRE
        - Si hay menos del minimo_visible -> QUIEBRE_PARCIAL
        - En caso contrario -> OK
        """
        conteo_esperado_ok = 0
        conteo_otro_producto = 0
        conteo_desorden = 0

        for c in clases_detectadas:
            if c.rol == 'DESORDENADO':
                conteo_desorden += 1
            elif c.rol == 'PRODUCTO_OK':
                if c.producto_id == slot.producto_esperado_id:
                    conteo_esperado_ok += 1
                else:
                    conteo_otro_producto += 1

        if conteo_otro_producto > 0 and conteo_esperado_ok == 0:
            return ('MAL_UBICADO', conteo_esperado_ok)

        if conteo_desorden > 0 and conteo_esperado_ok < slot.minimo_visible:
            return ('DESORDEN', conteo_esperado_ok)

        if conteo_esperado_ok == 0:
            return ('QUIEBRE', 0)

        if conteo_esperado_ok < slot.minimo_visible:
            return ('QUIEBRE_PARCIAL', conteo_esperado_ok)

        if conteo_desorden > 0:
            return ('DESORDEN', conteo_esperado_ok)

        return ('OK', conteo_esperado_ok)

    @staticmethod
    def _abrir_o_actualizar_alerta(gondola: Gondola, slot: PlanogramaSlot, tipo_alerta: str) -> bool:
        producto = Producto.objects.get(pk=slot.producto_esperado_id)
        stock_disponible = producto.stock_actual

        if tipo_alerta in ['QUIEBRE', 'QUIEBRE_PARCIAL']:
            accion = 'REPONER' if stock_disponible > 0 else 'SIN_EXISTENCIAS'
        else:
            accion = 'ORDENAR'

        alerta_existente = AlertaVisual.objects.filter(
            slot=slot,
            tipo=tipo_alerta,
            estado__in=['PENDIENTE', 'EN_REPOSICION']
        ).first()

        if alerta_existente:
            # Actualizamos acción sugerida si el stock cambió y recalculamos pérdida parcial
            if alerta_existente.accion_sugerida != accion:
                alerta_existente.accion_sugerida = accion
                alerta_existente.save(update_fields=['accion_sugerida'])
            if tipo_alerta in ['QUIEBRE', 'QUIEBRE_PARCIAL']:
                EstimadorPerdidasService.consolidar_metrica_alerta(alerta_existente)
            return False

        nueva_alerta = AlertaVisual.objects.create(
            gondola=gondola,
            slot=slot,
            producto=producto,
            tipo=tipo_alerta,
            estado='PENDIENTE',
            accion_sugerida=accion,
            stock_momento_deteccion=stock_disponible
        )
        # Congela la captura que confirmó la alerta (evidencia para el reponedor)
        try:
            from . import frames
            if frames.guardar_evidencia(nueva_alerta.pk, gondola.codigo):
                nueva_alerta.evidencia_en = timezone.now()
                nueva_alerta.save(update_fields=['evidencia_en'])
        except Exception:  # la evidencia nunca debe impedir abrir la alerta
            pass
        if tipo_alerta in ['QUIEBRE', 'QUIEBRE_PARCIAL']:
            EstimadorPerdidasService.consolidar_metrica_alerta(nueva_alerta)
        return nueva_alerta.pk

    @staticmethod
    def _resolver_alertas_de_slot(slot: PlanogramaSlot) -> int:
        alertas_abiertas = AlertaVisual.objects.filter(
            slot=slot,
            estado__in=['PENDIENTE', 'EN_REPOSICION']
        )
        ahora = timezone.now()
        contador = 0
        for alerta in alertas_abiertas:
            alerta.estado = 'RESUELTA'
            alerta.resuelta_en = ahora
            if not alerta.resultado:
                alerta.resultado = 'CORREGIDO' if alerta.tomada_en else 'AUTO'
            alerta.save(update_fields=['estado', 'resuelta_en', 'resultado'])
            if alerta.tipo in ['QUIEBRE', 'QUIEBRE_PARCIAL']:
                EstimadorPerdidasService.consolidar_metrica_alerta(alerta)
            contador += 1
        return contador