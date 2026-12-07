from django.core.management.base import BaseCommand
from django.db import transaction
from modulo_principal.models import Categoria, Producto
from gondolas.models import (
    Gondola, Planograma, PlanogramaSlot, ClaseDeteccion,
    SlotEstado, PerfilVentaProducto
)


class Command(BaseCommand):
    help = "Inicializa los 5 productos del modelo YOLO, la Góndola G-01, su Planograma v1 y perfiles horarios de venta."

    @transaction.atomic
    def handle(self, *args, **options):
        cat_abarrotes, _ = Categoria.objects.get_or_create(
            nombre="Abarrotes y Despensa",
            defaults={"descripcion": "Fideos, legumbres, conservas y abarrotes generales"}
        )

        # 1. Crear o actualizar los 5 productos entrenados en gondola_v3_unica
        productos_yolo = [
            {
                "codigo_serie": "780100000001",
                "nombre": "Porotos Tórtola Alianza 1kg",
                "precio_venta": 2190,
                "stock_actual": 24,  # Tiene stock en bodega -> sugerirá REPONER
                "stock_critico": 5,
                "clase_yolo": "alianza_ok",
                "tasa_hora_punta": 4.2,
            },
            {
                "codigo_serie": "780100000002",
                "nombre": "Spaghetti N°5 Aconcagua 400g",
                "precio_venta": 1090,
                "stock_actual": 40,
                "stock_critico": 8,
                "clase_yolo": "aconcagua_ok",
                "tasa_hora_punta": 6.5,
            },
            {
                "codigo_serie": "780100000003",
                "nombre": "Salsa de Tomate Lucchetti Pack",
                "precio_venta": 1690,
                "stock_actual": 18,
                "stock_critico": 4,
                "clase_yolo": "luchetti_ok",
                "tasa_hora_punta": 5.8,
            },
            {
                "codigo_serie": "780100000004",
                "nombre": "Garbanzos Sin Piel Bonanza 1kg",
                "precio_venta": 1890,
                "stock_actual": 0,   # Stock 0 para demostrar alerta SIN_EXISTENCIAS
                "stock_critico": 5,
                "clase_yolo": "bonanza_ok",
                "tasa_hora_punta": 3.4,
            },
            {
                "codigo_serie": "780100000005",
                "nombre": "Lentejas 6mm Coliseo 1kg",
                "precio_venta": 1950,
                "stock_actual": 15,
                "stock_critico": 5,
                "clase_yolo": "coliseo_ok",
                "tasa_hora_punta": 3.9,
            },
        ]

        mapa_productos = {}
        for item in productos_yolo:
            prod, _ = Producto.objects.update_or_create(
                codigo_serie=item["codigo_serie"],
                defaults={
                    "nombre": item["nombre"],
                    "categoria": cat_abarrotes,
                    "precio_venta": item["precio_venta"],
                    "stock_actual": item["stock_actual"],
                    "stock_critico": item["stock_critico"],
                    "activo": True,
                }
            )
            mapa_productos[item["clase_yolo"]] = prod

            # Mapear ClaseDeteccion de YOLO -> Producto
            ClaseDeteccion.objects.update_or_create(
                nombre_clase_yolo=item["clase_yolo"],
                defaults={"rol": "PRODUCTO_OK", "producto": prod}
            )

            # Generar perfil horario realista (Lunes=0 a Domingo=6, 08:00 a 22:00 hrs)
            for dia in range(7):
                factor_dia = 1.25 if dia in [4, 5, 6] else 1.0  # Viernes-Domingo vende más
                for hora in range(24):
                    if 8 <= hora <= 21:
                        factor_hora = 1.0 if hora in [12, 13, 18, 19, 20] else 0.55
                        tasa = round(item["tasa_hora_punta"] * factor_dia * factor_hora, 2)
                    else:
                        tasa = 0.05
                    PerfilVentaProducto.objects.update_or_create(
                        producto=prod,
                        dia_semana=dia,
                        hora=hora,
                        defaults={"unidades_hora_promedio": tasa, "muestras_dias": 30}
                    )

        # Clase genérica para desordenado en gondola_v3_unica
        ClaseDeteccion.objects.update_or_create(
            nombre_clase_yolo="desordenado",
            defaults={"rol": "DESORDENADO", "producto": None}
        )

        # 2. Crear Góndola Funcional G-01 y otras góndolas escalables de ejemplo
        gondola_g1, _ = Gondola.objects.update_or_create(
            codigo="G-01",
            defaults={
                "nombre": "Góndola Abarrotes",
                "categoria": cat_abarrotes,
                "ubicacion": "Pasillo 1 - Cabecera Norte",
                "activa": True,
            }
        )

        Gondola.objects.get_or_create(
            codigo="G-02",
            defaults={
                "nombre": "Góndola Lácteos y Refrigerados",
                "categoria": cat_abarrotes,
                "ubicacion": "Pasillo 2 - Lateral",
                "activa": True,
            }
        )

        # 3. Crear Planograma v1 para G-01 con sus 5 slots y ROIs normalizados (0.0 a 1.0)
        planograma, _ = Planograma.objects.update_or_create(
            gondola=gondola_g1,
            version=1,
            defaults={
                "estado": "VIGENTE",
                "umbral_apertura_snapshots": 3,
                "umbral_cierre_snapshots": 2,
            }
        )

        definicion_slots = [
            {"nivel": 1, "posicion": 1, "prod": mapa_productos["alianza_ok"],   "facing": 2, "minimo": 1, "roi": (0.12, 0.12, 0.45, 0.44)},
            {"nivel": 1, "posicion": 2, "prod": mapa_productos["aconcagua_ok"], "facing": 2, "minimo": 1, "roi": (0.45, 0.12, 0.78, 0.44)},
            {"nivel": 2, "posicion": 1, "prod": mapa_productos["luchetti_ok"],  "facing": 1, "minimo": 1, "roi": (0.15, 0.44, 0.78, 0.585)},
            {"nivel": 3, "posicion": 1, "prod": mapa_productos["coliseo_ok"],   "facing": 1, "minimo": 1, "roi": (0.15, 0.585, 0.47, 0.78)},
            {"nivel": 3, "posicion": 2, "prod": mapa_productos["bonanza_ok"],   "facing": 1, "minimo": 1, "roi": (0.47, 0.585, 0.78, 0.78)},
        ]
        
        for s in definicion_slots:
            slot_obj, _ = PlanogramaSlot.objects.update_or_create(
                planograma=planograma,
                nivel=s["nivel"],
                posicion=s["posicion"],
                defaults={
                    "producto_esperado": s["prod"],
                    "facing_esperado": s["facing"],
                    "minimo_visible": s["minimo"],
                    "roi_x_min": s["roi"][0],
                    "roi_y_min": s["roi"][1],
                    "roi_x_max": s["roi"][2],
                    "roi_y_max": s["roi"][3],
                }
            )
            SlotEstado.objects.get_or_create(slot=slot_obj)

        self.stdout.write(self.style.SUCCESS("Seed YOLO Góndola G-01 y Planograma v1 completado con éxito."))