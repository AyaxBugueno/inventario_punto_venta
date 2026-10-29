"""Pruebas del editor de planogramas (borrador → publicación)."""
import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from modulo_principal.models import Producto, UsuarioCustom
from gondolas.models import AlertaVisual, Gondola, MetricaQuiebre, Planograma
from gondolas.planogramas import asignar_niveles_y_posiciones

pytestmark = pytest.mark.django_db
PWD = 'Str0ng!Pass_2026'


@pytest.fixture
def seed():
    call_command('seed_gondola_yolo', verbosity=0)


@pytest.fixture
def g1(seed):
    return Gondola.objects.get(codigo='G-01')


@pytest.fixture
def admin():
    return UsuarioCustom.objects.create_user('admin1', password=PWD, rol='ADMIN')


@pytest.fixture
def vendedor():
    return UsuarioCustom.objects.create_user('vend1', password=PWD)


def como(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


def url(g, nombre='planograma-editor'):
    return f'/api/gondolas/{g.id}/{nombre}/'


def zona(producto, x0, y0, x1, y1, **extra):
    return {'producto_esperado': producto.id, 'roi_x_min': x0, 'roi_y_min': y0,
            'roi_x_max': x1, 'roi_y_max': y1, **extra}


def snapshot(detecciones=None, codigo='G-01', n=1):
    r = None
    for _ in range(n):
        r = APIClient().post('/api/vision/snapshots/',
                             {'gondola_codigo': codigo, 'detections': detecciones or []}, format='json')
    return r


# ------------------------------------------------------------------ permisos
def test_solo_admin_puede_editar(g1, vendedor):
    c = como(vendedor)
    assert c.get(url(g1)).status_code == 403
    assert c.post(url(g1)).status_code == 403
    assert c.put(url(g1), {'slots': []}, format='json').status_code == 403
    assert c.delete(url(g1)).status_code == 403
    assert c.post(url(g1, 'publicar-planograma')).status_code == 403


def test_vendedor_sigue_viendo_el_monitor(g1, vendedor):
    assert como(vendedor).get('/api/gondolas/').status_code == 200


# ------------------------------------------------------------------ borrador
def test_crear_borrador_copia_el_vigente(g1, admin):
    r = como(admin).post(url(g1))
    assert r.status_code == 201
    b, v = r.json()['borrador'], r.json()['vigente']
    assert r.json()['gondola']['codigo'] == 'G-01'
    assert b['estado'] == 'BORRADOR' and b['version'] == v['version'] + 1
    assert len(b['slots']) == len(v['slots']) == 5
    assert {s['producto_esperado'] for s in b['slots']} == {s['producto_esperado'] for s in v['slots']}
    assert b['id'] != v['id']


def test_solo_un_borrador_por_gondola(g1, admin):
    c = como(admin)
    a = c.post(url(g1))
    b = c.post(url(g1))
    assert a.status_code == 201 and b.status_code == 200
    assert a.json()['borrador']['id'] == b.json()['borrador']['id']
    assert Planograma.objects.filter(gondola=g1, estado='BORRADOR').count() == 1


def test_gondola_sin_planograma_parte_vacia(seed, admin):
    g2 = Gondola.objects.get(codigo='G-02')
    r = como(admin).post(url(g2))
    assert r.status_code == 201
    assert r.json()['vigente'] is None and r.json()['borrador']['slots'] == []
    assert como(admin).post(url(g2, 'publicar-planograma')).status_code == 400  # vacío


def test_guardar_sin_borrador_falla(g1, admin):
    assert como(admin).put(url(g1), {'slots': []}, format='json').status_code == 400


def test_guardar_reemplaza_zonas_y_deriva_niveles(g1, admin):
    c = como(admin)
    c.post(url(g1))
    p = list(Producto.objects.order_by('id')[:3])
    r = c.put(url(g1), {
        'umbral_apertura_snapshots': 4, 'umbral_cierre_snapshots': 1,
        'slots': [
            zona(p[2], 0.5, 0.6, 0.9, 0.9),   # abajo derecha
            zona(p[0], 0.1, 0.1, 0.5, 0.4),   # arriba izquierda
            zona(p[1], 0.5, 0.1, 0.9, 0.4),   # arriba derecha
        ]}, format='json')
    assert r.status_code == 200
    b = r.json()['borrador']
    assert (b['umbral_apertura_snapshots'], b['umbral_cierre_snapshots']) == (4, 1)
    assert [(s['nivel'], s['posicion'], s['producto_esperado']) for s in b['slots']] == [
        (1, 1, p[0].id), (1, 2, p[1].id), (2, 1, p[2].id)]
    assert len(r.json()['vigente']['slots']) == 5  # el vigente no se toca


@pytest.mark.parametrize('roi', [
    (0.6, 0.1, 0.4, 0.5),     # x invertido
    (0.1, 0.1, 0.11, 0.5),    # demasiado angosta
    (0.1, 0.1, 0.5, 0.11),    # demasiado baja
    (-0.1, 0.1, 0.5, 0.5),    # fuera de rango
    (0.1, 0.1, 1.2, 0.5),     # fuera de rango
])
def test_geometria_invalida_se_rechaza(g1, admin, roi):
    c = como(admin)
    c.post(url(g1))
    p = Producto.objects.first()
    assert c.put(url(g1), {'slots': [zona(p, *roi)]}, format='json').status_code == 400


def test_producto_inexistente_se_rechaza(g1, admin):
    c = como(admin)
    c.post(url(g1))
    mala = {'producto_esperado': 999999, 'roi_x_min': .1, 'roi_y_min': .1, 'roi_x_max': .5, 'roi_y_max': .5}
    assert c.put(url(g1), {'slots': [mala]}, format='json').status_code == 400


def test_descartar_borrador_no_toca_el_vigente(g1, admin):
    c = como(admin)
    c.post(url(g1))
    assert c.delete(url(g1)).status_code == 204
    estado = c.get(url(g1)).json()
    assert estado['borrador'] is None and len(estado['vigente']['slots']) == 5


# ------------------------------------------------------------------ publicar
def test_publicar_versiona_y_archiva(g1, admin):
    c = como(admin)
    antes = Planograma.objects.get(gondola=g1, estado='VIGENTE')
    c.post(url(g1))
    r = c.post(url(g1, 'publicar-planograma'))
    assert r.status_code == 200
    antes.refresh_from_db()
    assert antes.estado == 'ARCHIVADO'
    nuevo = Planograma.objects.get(gondola=g1, estado='VIGENTE')
    assert nuevo.version == antes.version + 1 and r.json()['version_publicada'] == nuevo.version
    assert r.json()['borrador'] is None
    assert c.post(url(g1, 'publicar-planograma')).status_code == 400  # ya no hay borrador


def test_publicar_cierra_alertas_y_conserva_la_perdida(g1, admin):
    snapshot(n=3)  # 5 quiebres abiertos
    assert AlertaVisual.objects.filter(estado='PENDIENTE').count() == 5
    c = como(admin)
    c.post(url(g1))
    r = c.post(url(g1, 'publicar-planograma'))
    assert r.json()['alertas_cerradas'] == 5
    assert AlertaVisual.objects.filter(estado__in=['PENDIENTE', 'EN_REPOSICION']).count() == 0
    cerradas = AlertaVisual.objects.all()
    assert cerradas.count() == 5  # el historial se conserva
    assert all(a.estado == 'RESUELTA' and 'planograma' in a.motivo_descarte for a in cerradas)
    assert MetricaQuiebre.objects.count() == 5  # la pérdida queda registrada


def test_editar_no_interrumpe_la_deteccion_en_vivo(g1, admin):
    como(admin).post(url(g1))  # borrador abierto
    r = snapshot()
    assert r.status_code == 200 and len(r.json()['slots']) == 5  # sigue usando el vigente


def test_el_motor_usa_el_planograma_nuevo(g1, admin):
    """Extremo a extremo: mover una zona y comprobar que la detección cae en la nueva ubicación."""
    c = como(admin)
    c.post(url(g1))
    alianza = Producto.objects.get(codigo_serie='780100000001')
    c.put(url(g1), {'slots': [zona(alianza, 0.6, 0.6, 0.95, 0.95)]}, format='json')
    c.post(url(g1, 'publicar-planograma'))

    # Antes (ROI original) esa posición no pertenecía a ninguna zona; ahora sí.
    det = [{'class_name': 'alianza_ok', 'confidence': 0.9, 'cx': 0.8, 'cy': 0.8}]
    r = snapshot(det, n=2)
    zona_resp = r.json()['slots'][0]
    assert len(r.json()['slots']) == 1
    assert zona_resp['facing_detectado'] == 1 and zona_resp['estado_actual'] == 'OK'


# ------------------------------------------------------------------ geometría
def test_derivacion_de_niveles_coincide_con_el_seed(g1):
    esperado = {(s.nivel, s.posicion): s.producto_esperado_id
                for s in Planograma.objects.get(gondola=g1, estado='VIGENTE').slots.all()}
    entrada = [{'k': (s.nivel, s.posicion), 'roi_x_min': s.roi_x_min, 'roi_y_min': s.roi_y_min,
                'roi_x_max': s.roi_x_max, 'roi_y_max': s.roi_y_max}
               for s in reversed(list(Planograma.objects.get(gondola=g1, estado='VIGENTE').slots.all()))]
    for s in asignar_niveles_y_posiciones(entrada):
        assert (s['nivel'], s['posicion']) == s['k']
    assert len(esperado) == 5
