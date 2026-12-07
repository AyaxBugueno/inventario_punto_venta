"""
Plano referencial de la sala (vista desde arriba): 5 pasillos con 4 caras de góndola cada uno.

    python manage.py preparar_plano

Ubica las góndolas G-01..G-20 en su pasillo, les asigna la categoría de su sección y
actualiza el texto de ubicación. El dibujo de los muros, la carnicería, las cajas, etc.
está en frontend/src/config/planoSala.ts (mismas coordenadas normalizadas 0..1).
Si una sucursal real entrega su croquis, basta con cambiar PASILLOS y esas zonas.
"""
from django.core.management.base import BaseCommand
from django.db import transaction

from gondolas.models import Gondola
from gondolas.models_plano import PlanoTienda, UbicacionGondola
from modulo_principal.models import Categoria

# Mismos parámetros que frontend/src/config/planoSala.ts
X0, PASO, COLUMNA, CARA = 0.17, 0.12, 0.06, 0.03
TRAMOS = [(0.20, 0.26), (0.48, 0.26)]  # (y, alto) de los dos tramos de cada pasillo

# Pasillo -> (nombre, [izq-tramo1, izq-tramo2, der-tramo1, der-tramo2])
PASILLOS = [
    ('Desayuno', ['G-11', 'G-13', 'G-14', 'G-02']),
    ('Despensa', ['G-01', 'G-18', 'G-12', 'G-19']),
    ('Snacks y dulces', ['G-05', 'G-06', 'G-17', 'G-07']),
    ('Bebidas y licores', ['G-03', 'G-04', 'G-20', 'G-08']),
    ('Hogar y cuidado personal', ['G-09', 'G-10', 'G-16', 'G-15']),
]


class Command(BaseCommand):
    help = 'Ubica las góndolas en el plano referencial de la sala (5 pasillos).'

    @transaction.atomic
    def handle(self, *args, **opts):
        plano = PlanoTienda.objects.first()
        if plano is None:
            plano = PlanoTienda.objects.create(nombre='Sucursal Ovalle', ancho_m=40, alto_m=24)
        plano.nombre, plano.ancho_m, plano.alto_m = 'Sucursal Ovalle · plano referencial', 40, 24
        plano.save()

        movidas = 0
        for k, (seccion, codigos) in enumerate(PASILLOS, start=1):
            for j, codigo in enumerate(codigos):
                g = Gondola.objects.filter(codigo=codigo).first()
                if g is None:
                    continue
                derecha = j >= 2
                tramo = j % 2
                x = X0 + (k - 1) * PASO + CARA if not derecha else X0 + k * PASO
                y, alto = TRAMOS[tramo]
                UbicacionGondola.objects.update_or_create(gondola=g, defaults={
                    'plano': plano, 'x': x, 'y': y, 'ancho': CARA, 'alto': alto})
                nombre_cat = g.nombre.replace('Góndola ', '').strip() or seccion
                g.categoria, _ = Categoria.objects.get_or_create(nombre=nombre_cat)
                g.ubicacion = f"Pasillo {k} · {seccion} · {'derecha' if derecha else 'izquierda'}, tramo {tramo + 1}"
                g.save(update_fields=['categoria', 'ubicacion'])
                movidas += 1
        self.stdout.write(self.style.SUCCESS(f'Plano listo: {movidas} góndolas ubicadas en 5 pasillos.'))
