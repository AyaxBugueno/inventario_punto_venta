"""
Almacén del último frame analizado por el worker YOLO para cada góndola.

El worker sube el frame ya anotado (con las cajas que dibujó el modelo) y el
frontend lo muestra. Así lo que se ve en pantalla es exactamente lo que YOLO
analizó, no un video aparte.

Se guarda en disco (runtime_frames/<codigo>.jpg + .json). La escritura es
atómica: un lector nunca ve un archivo a medio escribir.
"""
import json
import os
import tempfile
from pathlib import Path

from django.conf import settings


def _directorio() -> Path:
    ruta = getattr(settings, 'VISION_FRAMES_DIR', None) or Path(settings.BASE_DIR) / 'runtime_frames'
    ruta = Path(ruta)
    ruta.mkdir(parents=True, exist_ok=True)
    return ruta


def _base(codigo: str) -> Path:
    # Solo caracteres seguros: el código viene de una petición HTTP.
    seguro = ''.join(c for c in codigo if c.isalnum() or c in '-_')
    if not seguro:
        raise ValueError('Código de góndola inválido.')
    return _directorio() / seguro


def _escribir_atomico(destino: Path, datos: bytes) -> None:
    fd, tmp = tempfile.mkstemp(dir=destino.parent, suffix='.tmp')
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(datos)
        os.replace(tmp, destino)
    except BaseException:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise


def guardar_frame(codigo: str, jpeg: bytes, meta: dict) -> None:
    base = _base(codigo)
    _escribir_atomico(base.with_suffix('.jpg'), jpeg)
    _escribir_atomico(base.with_suffix('.json'), json.dumps(meta).encode('utf-8'))


def leer_frame(codigo: str):
    """Devuelve (jpeg_bytes, meta) o None si todavía no llegó ningún frame."""
    base = _base(codigo)
    try:
        jpeg = base.with_suffix('.jpg').read_bytes()
    except FileNotFoundError:
        return None
    try:
        meta = json.loads(base.with_suffix('.json').read_text(encoding='utf-8'))
    except (FileNotFoundError, json.JSONDecodeError):
        meta = {}
    return jpeg, meta

# ---------------------------------------------------------------------------
# Evidencia de alertas: copia congelada del frame que confirmó cada alerta.
# Así el reponedor ve exactamente la situación detectada, no el video en curso.
# ---------------------------------------------------------------------------
def _ruta_evidencia(alerta_id: int) -> Path:
    carpeta = _directorio() / 'evidencias'
    carpeta.mkdir(parents=True, exist_ok=True)
    return carpeta / f'{int(alerta_id)}.jpg'


def guardar_evidencia(alerta_id: int, codigo_gondola: str) -> bool:
    """Copia el último frame de la góndola como evidencia de la alerta."""
    leido = leer_frame(codigo_gondola)
    if leido is None:
        return False
    _escribir_atomico(_ruta_evidencia(alerta_id), leido[0])
    return True


def guardar_evidencia_bytes(alerta_id: int, jpeg: bytes) -> None:
    """Guarda la captura exacta que envía el worker (reemplaza la copia provisoria)."""
    _escribir_atomico(_ruta_evidencia(alerta_id), jpeg)


def leer_evidencia(alerta_id: int):
    try:
        return _ruta_evidencia(alerta_id).read_bytes()
    except FileNotFoundError:
        return None
