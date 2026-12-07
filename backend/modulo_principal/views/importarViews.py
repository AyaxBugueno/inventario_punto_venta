"""
Importación del catálogo de productos desde un archivo CSV exportado del ERP.

POST /api/productos/importar/   multipart: archivo=<csv>, confirmar=true|false

El monitor no se conecta al ERP: una persona exporta el maestro de productos a CSV
(o lo guarda como CSV desde Excel) y lo sube aquí. Con confirmar=false solo se valida
y se devuelve una vista previa; con confirmar=true se crean o actualizan los productos.
Nunca se modifica el stock.
"""
import csv
import io

from django.db import transaction
from rest_framework import status
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import Categoria, Marca, Producto
from ..utils.permissions import EsAdministrador

MAX_BYTES = 2 * 1024 * 1024
ALIAS = {
    'codigo_serie': ('sku', 'codigo', 'código', 'codigo_serie', 'codigo_barras', 'código de barras', 'ean'),
    'nombre': ('nombre', 'descripcion_corta', 'producto', 'glosa'),
    'categoria': ('categoria', 'categoría', 'familia', 'seccion', 'sección'),
    'marca': ('marca', 'fabricante'),
    'proveedor': ('proveedor', 'distribuidor'),
    'precio_venta': ('precio', 'precio_venta', 'precio venta', 'pvp'),
    'descripcion': ('descripcion', 'descripción', 'detalle'),
}


def _leer_csv(archivo):
    crudo = archivo.read()
    for enc in ('utf-8-sig', 'latin-1'):
        try:
            texto = crudo.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    muestra = texto[:2048]
    try:
        dialecto = csv.Sniffer().sniff(muestra, delimiters=';,\t')
    except csv.Error:
        dialecto = csv.excel
        dialecto.delimiter = ';' if muestra.count(';') > muestra.count(',') else ','
    lector = csv.DictReader(io.StringIO(texto), dialect=dialecto)
    columnas = {}
    for col in lector.fieldnames or []:
        clave = (col or '').strip().lower()
        for destino, alias in ALIAS.items():
            if clave in alias and destino not in columnas:
                columnas[destino] = col
    return lector, columnas


def _precio(valor):
    limpio = ''.join(ch for ch in str(valor or '') if ch.isdigit() or ch in ',.')
    if not limpio:
        return None
    limpio = limpio.replace('.', '').replace(',', '.') if ',' in limpio else limpio.replace('.', '')
    try:
        return max(int(round(float(limpio))), 0)
    except ValueError:
        return None


class ImportarCatalogoView(APIView):
    permission_classes = [IsAuthenticated, EsAdministrador]
    parser_classes = [MultiPartParser]

    def post(self, request):
        archivo = request.FILES.get('archivo')
        if archivo is None:
            return Response({'detail': 'Adjunta el archivo CSV en el campo "archivo".'}, status=status.HTTP_400_BAD_REQUEST)
        if archivo.size > MAX_BYTES:
            return Response({'detail': 'El archivo supera los 2 MB.'}, status=status.HTTP_400_BAD_REQUEST)
        confirmar = str(request.data.get('confirmar', 'false')).lower() in ('1', 'true', 'si', 'sí')

        lector, cols = _leer_csv(archivo)
        faltan = [c for c in ('codigo_serie', 'nombre') if c not in cols]
        if faltan:
            return Response({
                'detail': 'El archivo debe tener al menos las columnas SKU (o código) y nombre.',
                'columnas_encontradas': lector.fieldnames,
            }, status=status.HTTP_400_BAD_REQUEST)

        existentes = {p.codigo_serie: p for p in Producto.objects.select_related('categoria', 'marca')}
        vistos, nuevos, actualizados, sin_cambios, errores, preview = set(), 0, 0, 0, [], []
        filas_validas = []
        for n, fila in enumerate(lector, start=2):
            sku = (fila.get(cols['codigo_serie']) or '').strip()
            nombre = (fila.get(cols['nombre']) or '').strip()
            if not sku or not nombre:
                errores.append({'fila': n, 'error': 'Falta SKU o nombre.'})
                continue
            if len(sku) > 13:
                errores.append({'fila': n, 'error': f'SKU "{sku}" supera 13 caracteres.'})
                continue
            if sku in vistos:
                errores.append({'fila': n, 'error': f'SKU "{sku}" repetido en el archivo.'})
                continue
            vistos.add(sku)
            datos = {
                'nombre': nombre[:200],
                'categoria': (fila.get(cols['categoria']) or '').strip()[:100] if 'categoria' in cols else '',
                'marca': (fila.get(cols['marca']) or '').strip()[:100] if 'marca' in cols else '',
                'proveedor': (fila.get(cols['proveedor']) or '').strip()[:150] if 'proveedor' in cols else '',
                'precio_venta': _precio(fila.get(cols['precio_venta'])) if 'precio_venta' in cols else None,
                'descripcion': (fila.get(cols['descripcion']) or '').strip() if 'descripcion' in cols else '',
            }
            actual = existentes.get(sku)
            if actual is None:
                accion = 'NUEVO'; nuevos += 1
            elif (actual.nombre != datos['nombre']
                  or (datos['precio_venta'] is not None and actual.precio_venta != datos['precio_venta'])
                  or (datos['categoria'] and (actual.categoria.nombre if actual.categoria else '') != datos['categoria'])
                  or (datos['marca'] and (actual.marca.nombre if actual.marca else '') != datos['marca'])):
                accion = 'ACTUALIZA'; actualizados += 1
            else:
                accion = 'SIN_CAMBIOS'; sin_cambios += 1
            filas_validas.append((sku, datos, accion))
            if len(preview) < 20:
                preview.append({'fila': n, 'sku': sku, **datos, 'accion': accion})

        resumen = {
            'nuevos': nuevos, 'actualizados': actualizados, 'sin_cambios': sin_cambios,
            'errores': errores[:50], 'total_errores': len(errores), 'vista_previa': preview,
            'confirmado': False,
        }
        if not confirmar:
            return Response(resumen)

        with transaction.atomic():
            cache_cat = {c.nombre.lower(): c for c in Categoria.objects.all()}
            cache_marca = {m.nombre.lower(): m for m in Marca.objects.all()}
            for sku, datos, accion in filas_validas:
                if accion == 'SIN_CAMBIOS':
                    continue
                cat = None
                if datos['categoria']:
                    cat = cache_cat.get(datos['categoria'].lower())
                    if cat is None:
                        cat = Categoria.objects.create(nombre=datos['categoria'])
                        cache_cat[cat.nombre.lower()] = cat
                prod = existentes.get(sku) or Producto(codigo_serie=sku, stock_actual=0)
                prod.nombre = datos['nombre']
                if cat is not None:
                    prod.categoria = cat
                if datos['marca']:
                    marca = cache_marca.get(datos['marca'].lower())
                    if marca is None:
                        marca = Marca.objects.create(nombre=datos['marca'], proveedor=datos['proveedor'])
                        cache_marca[marca.nombre.lower()] = marca
                    elif datos['proveedor'] and marca.proveedor != datos['proveedor']:
                        marca.proveedor = datos['proveedor']; marca.save(update_fields=['proveedor'])
                    prod.marca = marca
                if datos['precio_venta'] is not None:
                    prod.precio_venta = datos['precio_venta']
                if datos['descripcion']:
                    prod.descripcion = datos['descripcion']
                prod.save()
        resumen['confirmado'] = True
        return Response(resumen, status=status.HTTP_200_OK)
