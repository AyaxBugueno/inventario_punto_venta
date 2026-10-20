import hmac
import logging
import os

from rest_framework.permissions import BasePermission

logger = logging.getLogger(__name__)


class TieneClaveDispositivo(BasePermission):
    """
    Protege los endpoints que usa el worker de visión (snapshots y frames).

    Define la variable de entorno VISION_API_KEY en el servidor y envía la misma
    clave en la cabecera X-Device-Key desde el worker.

    Si VISION_API_KEY no está definida, se permite el acceso (modo desarrollo)
    y se deja una advertencia en el log. No dejes eso así en un despliegue real.
    """

    message = 'Clave de dispositivo inválida o ausente.'

    def has_permission(self, request, view):
        esperada = os.environ.get('VISION_API_KEY', '')
        if not esperada:
            logger.warning('VISION_API_KEY no definida: endpoints de visión abiertos (modo desarrollo).')
            return True
        recibida = request.META.get('HTTP_X_DEVICE_KEY', '')
        return hmac.compare_digest(recibida.encode('utf-8'), esperada.encode('utf-8'))