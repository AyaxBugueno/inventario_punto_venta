"""
Deja la base lista para la demostración del monitor de góndolas:
  1. Crea (o actualiza) un usuario por rol: jefatura, reponedor y admin_ti.
  2. Quita la palabra "Prototipo" del nombre de las góndolas.
  3. Completa la marca de los productos que la tengan en el nombre (si el catálogo no la trajo).
  4. Asigna el equipo de reposición: el reponedor interno a su zona (góndolas) y el
     reponedor externo (mercaderista) a sus marcas.

    python manage.py preparar_demo --password "Demo2026!"
"""
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from gondolas.models import AsignacionReponedor, Gondola
from modulo_principal.models import Marca, Producto

# Marcas reconocibles en los nombres del catálogo de demostración
MARCAS_CONOCIDAS = ['Aconcagua', 'Alianza', 'Bonanza', 'Carozzi', 'Coliseo', 'Lucchetti', 'Tucapel',
                    'Colun', 'Soprole', 'Nestlé', 'Watts', 'Costa', 'McKay', 'Coca-Cola', 'CCU']
# Zona del reponedor interno y marcas del mercaderista externo
ZONA_INTERNO = ['G-01', 'G-02', 'G-13', 'G-14', 'G-18']
MARCAS_EXTERNO = ['Lucchetti', 'Alianza']

USUARIOS = [
    ('jefatura', 'Camila', 'Rojas', 'JEFATURA'),
    ('reponedor', 'Pedro', 'Muñoz', 'REPONEDOR'),
    ('mercaderista', 'Sofía', 'Díaz', 'REPONEDOR'),
    ('admin_ti', 'Juan Pablo', 'Vergara', 'ADMIN'),
]


class Command(BaseCommand):
    help = 'Crea un usuario de demostración por rol (jefatura, reponedor, admin_ti).'

    def add_arguments(self, parser):
        parser.add_argument('--password', default='Demo2026!')

    def handle(self, *args, **opts):
        User = get_user_model()
        for username, nombre, apellido, rol in USUARIOS:
            u, creado = User.objects.get_or_create(username=username)
            u.first_name, u.last_name, u.rol = nombre, apellido, rol
            u.is_active = True
            u.set_password(opts['password'])
            u.save()
            self.stdout.write(f"{'Creado' if creado else 'Actualizado'}: {username} ({rol})")
        self.stdout.write(self.style.SUCCESS(f"Contraseña de los usuarios de demostración: {opts['password']}"))

        for g in Gondola.objects.filter(nombre__icontains='Prototipo'):
            nuevo = g.nombre.replace(' Prototipo (Visión Activa)', '').replace(' Prototipo', '').strip()
            self.stdout.write(f"Góndola {g.codigo}: '{g.nombre}' -> '{nuevo}'")
            g.nombre = nuevo
            g.save(update_fields=['nombre'])

        # Marcas a partir del nombre (solo si el producto no tiene una)
        completados = 0
        for p in Producto.objects.filter(marca__isnull=True):
            nombre = p.nombre.lower()
            encontrada = next((m for m in MARCAS_CONOCIDAS if m.lower() in nombre), None)
            if encontrada:
                p.marca, _ = Marca.objects.get_or_create(nombre=encontrada)
                p.save(update_fields=['marca'])
                completados += 1
        self.stdout.write(f"Productos con marca completada: {completados}")

        # Equipo de reposición
        pedro = User.objects.get(username='reponedor')
        a, _ = AsignacionReponedor.objects.get_or_create(usuario=pedro)
        a.tipo, a.empresa = 'INTERNO', ''
        a.save()
        a.gondolas.set(Gondola.objects.filter(codigo__in=ZONA_INTERNO))
        a.marcas.clear()
        sofia = User.objects.get(username='mercaderista')
        b, _ = AsignacionReponedor.objects.get_or_create(usuario=sofia)
        b.tipo, b.empresa = 'EXTERNO', 'Mercaderismo de proveedor'
        b.save()
        b.gondolas.clear()
        b.marcas.set(Marca.objects.filter(nombre__in=MARCAS_EXTERNO))
        self.stdout.write(f"Zona de Pedro (interno): {', '.join(a.gondolas.values_list('codigo', flat=True)) or 'todas'}")
        self.stdout.write(f"Marcas de Sofía (externa): {', '.join(b.marcas.values_list('nombre', flat=True)) or 'todas'}")
