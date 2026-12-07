"""Mapa de la tienda. Importar al final de gondolas/models.py:  from .models_plano import *  # noqa"""
from django.db import models
from .models import Gondola


class PlanoTienda(models.Model):
    nombre = models.CharField(max_length=120)
    ancho_m = models.FloatField(default=40.0, help_text="Ancho real de la sala en metros (solo proporción)")
    alto_m = models.FloatField(default=24.0, help_text="Alto real de la sala en metros (solo proporción)")
    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'plano_tienda'

    def __str__(self):
        return self.nombre


class UbicacionGondola(models.Model):
    """Posición de una góndola en el plano. Todo normalizado 0..1 sobre el plano."""
    plano = models.ForeignKey(PlanoTienda, on_delete=models.CASCADE, related_name='ubicaciones')
    gondola = models.OneToOneField(Gondola, on_delete=models.CASCADE, related_name='ubicacion_plano')
    x = models.FloatField(default=0.0)
    y = models.FloatField(default=0.0)
    ancho = models.FloatField(default=0.15)
    alto = models.FloatField(default=0.07)
    simulada = models.BooleanField(default=False, help_text="Alimentada por el worker simulado")

    class Meta:
        db_table = 'ubicacion_gondola'
