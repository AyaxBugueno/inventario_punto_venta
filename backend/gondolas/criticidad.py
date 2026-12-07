"""
Puntaje de criticidad 0..100 de una alerta abierta.

    puntaje = peso_tipo (hasta 50) + antigüedad (hasta 25) + venta perdida (hasta 25)

Todo configurable con un diccionario CRITICIDAD en settings.py (ver CONFIG).
"""
from django.conf import settings
from django.utils import timezone

CONFIG = {
    'peso_tipo': {'QUIEBRE': 50, 'QUIEBRE_PARCIAL': 30, 'MAL_UBICADO': 25, 'DESORDEN': 15},
    'minutos_max': 60,          # a partir de aquí la antigüedad aporta el máximo
    'perdida_max_pesos': 20000, # a partir de aquí la venta perdida aporta el máximo
    'niveles': [(70, 'CRITICA'), (50, 'ALTA'), (30, 'MEDIA'), (0, 'BAJA')],
}
CONFIG.update(getattr(settings, 'CRITICIDAD', {}))

SEVERIDAD_ESTADO = {'OK': 0, 'DESORDEN': 1, 'QUIEBRE_PARCIAL': 2, 'MAL_UBICADO': 3, 'QUIEBRE': 4}


def calcular(tipo: str, minutos: float, perdida_pesos: float) -> float:
    base = CONFIG['peso_tipo'].get(tipo, 10)
    antig = 25 * min(max(minutos, 0) / CONFIG['minutos_max'], 1)
    dinero = 25 * min(max(perdida_pesos, 0) / CONFIG['perdida_max_pesos'], 1)
    return round(base + antig + dinero, 1)


def nivel(puntaje: float) -> str:
    for umbral, nombre in CONFIG['niveles']:
        if puntaje >= umbral:
            return nombre
    return 'BAJA'


def evaluar(alerta, ahora=None) -> dict:
    """Devuelve minutos abierta, pérdida, puntaje y nivel de una AlertaVisual."""
    ahora = ahora or timezone.now()
    minutos = (ahora - alerta.detectada_en).total_seconds() / 60
    metrica = getattr(alerta, 'metrica', None)  # OneToOne inverso: puede no existir
    perdida = float(metrica.venta_perdida_pesos) if metrica else 0.0
    p = calcular(alerta.tipo, minutos, perdida)
    return {'minutos_abierta': round(minutos, 1), 'perdida_pesos': perdida,
            'puntaje': p, 'nivel_criticidad': nivel(p)}
