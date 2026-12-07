from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from gondolas.models import Gondola, Planograma, PlanogramaSlot, SlotEstado
from gondolas.models_plano import PlanoTienda, UbicacionGondola
from modulo_principal.models import Categoria, Producto

SECCIONES = [
    'Abarrotes', 'Lácteos', 'Bebidas', 'Licores', 'Snacks',
    'Dulces y chocolates', 'Panadería', 'Congelados', 'Aseo del hogar', 'Aseo personal',
    'Cereales', 'Aceites y conservas', 'Café y té', 'Galletas', 'Mascotas',
    'Bebé', 'Frutos secos', 'Pastas y arroces', 'Salsas', 'Fiambrería',
]
# Cuadrícula del plano: 4 filas x 5 columnas (G-01 queda arriba a la izquierda, es la real)
COLUMNAS, FILAS = 5, 4
ANCHO_G, ALTO_G = 0.15, 0.07
# 2 niveles x 2 posiciones, ROI normalizados dentro del frame de la góndola
SLOTS_SIM = [
    (1, 1, (0.08, 0.10, 0.50, 0.50)), (1, 2, (0.50, 0.10, 0.92, 0.50)),
    (2, 1, (0.08, 0.50, 0.50, 0.90)), (2, 2, (0.50, 0.50, 0.92, 0.90)),
]


class Command(BaseCommand):
    help = 'Crea el plano de la tienda con 20 góndolas (G-01 real + 19 simuladas) y sus planogramas.'

    @transaction.atomic
    def handle(self, *args, **opts):
        # seed_gondola_yolo reactiva la v1 de G-01: si ya hay un planograma vigente
        # (p. ej. publicado desde el editor) rompería la restricción de unicidad. Solo se usa en una BD virgen.
        g1 = Gondola.objects.filter(codigo='G-01').first()
        if not (g1 and g1.planogramas.filter(estado='VIGENTE').exists()):
            call_command('seed_gondola_yolo', verbosity=0)
        productos = list(Producto.objects.filter(codigo_serie__startswith='78010000000').order_by('codigo_serie'))
        if len(productos) < 2:
            raise CommandError('Faltan los productos YOLO. Ejecuta antes: manage.py seed_gondola_yolo')
        categoria, _ = Categoria.objects.get_or_create(nombre='Abarrotes y Despensa')

        plano, _ = PlanoTienda.objects.get_or_create(
            nombre='Supermercado Demo', defaults={'ancho_m': 40, 'alto_m': 24})

        for i in range(20):
            codigo = f'G-{i + 1:02d}'
            fila, col = divmod(i, COLUMNAS)
            x, y = 0.07 + col * 0.18, 0.14 + fila * 0.17
            es_real = (i == 0)

            gondola, _ = Gondola.objects.get_or_create(codigo=codigo, defaults={
                'nombre': f'Góndola {SECCIONES[i]}', 'categoria': categoria,
                'ubicacion': f'Pasillo {fila + 1}', 'activa': True})
            UbicacionGondola.objects.update_or_create(gondola=gondola, defaults={
                'plano': plano, 'x': x, 'y': y, 'ancho': ANCHO_G, 'alto': ALTO_G, 'simulada': not es_real})

            if es_real or gondola.planogramas.filter(estado='VIGENTE').exists():
                continue
            planograma = Planograma.objects.create(gondola=gondola, version=1, estado='VIGENTE')
            for k, (nivel, pos, roi) in enumerate(SLOTS_SIM):
                slot = PlanogramaSlot.objects.create(
                    planograma=planograma, nivel=nivel, posicion=pos,
                    producto_esperado=productos[(i + k) % len(productos)],
                    facing_esperado=3, minimo_visible=2,
                    roi_x_min=roi[0], roi_y_min=roi[1], roi_x_max=roi[2], roi_y_max=roi[3])
                SlotEstado.objects.get_or_create(slot=slot)

        self.stdout.write(self.style.SUCCESS('Tienda lista: 20 góndolas (G-01 real, 19 simuladas).'))