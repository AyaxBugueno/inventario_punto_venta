# Monitor OSA: rediseño (6 de diciembre de 2026)

## Cómo levantarlo después de estos cambios

```powershell
docker compose up
docker compose exec backend python manage.py migrate
docker compose exec backend python manage.py preparar_demo --password "Demo2026!"
```

`preparar_demo` crea un usuario por rol y quita la palabra "Prototipo" del nombre de las góndolas:

| Usuario | Rol | Entra a |
|---|---|---|
| `jefatura` | Jefatura de sala | /inicio |
| `reponedor` | Personal de reposición | /reponedor (vista de celular) |
| `admin_ti` | Administrador / TI | /inicio (además ve Categorías) |

Si el navegador queda con una sesión vieja, cierra sesión o borra el almacenamiento del sitio.

## Mapa de navegación

```
Login ─► según rol
├─ Reponedor (celular): Mis alertas ─► Detalle ─► Tomar / Resuelta / No corresponde
├─ Jefatura de sala: Inicio · Góndolas ─► Detalle (cámara + planograma) · Alertas (abiertas e historial)
│                    · Mapa de sala · Indicadores · Planogramas (editor) · Productos (importar catálogo)
└─ Administrador / TI: lo mismo que Jefatura + Categorías
```

Las pantallas del POS (Ventas, Punto de venta, Historial de ventas) siguen en `frontend/src/pages`, pero ya no tienen ruta ni aparecen en el menú.

## Backend

- Roles nuevos: `JEFATURA` y `REPONEDOR` (migración `0004_roles_monitor_gondolas`). `VENDEDOR` queda como rol heredado y se trata como reponedor.
- Jefatura puede editar y publicar planogramas, y mantener el catálogo de productos.
- `GET /api/indicadores/?dias=1|7|30`: OSA, cumplimiento de planograma, tiempo medio de resolución, tiempo de reacción, tasa de atención, tasa de descarte, serie diaria y góndolas/productos con más alertas.
- `GET /api/alertas/historial/?dias=&tipo=&estado=`: alertas cerradas, con quién las atendió y cuánto duraron.
- `POST /api/productos/importar/` (multipart: `archivo`, `confirmar`): importa el maestro de productos desde un CSV exportado del ERP. Primero valida y muestra una vista previa; no modifica el stock.
- `/api/alertas/priorizadas/` ahora incluye quién tomó cada alerta.
- `/api/gondolas/` devuelve todas las góndolas, sin paginar, con la versión vigente del planograma.

## Frontend

- Nueva marca (Monitor OSA · Super Mallorca · TodoCarnes) y un menú lateral según el rol.
- Pantallas nuevas: Inicio, Góndolas, Detalle de góndola, Alertas, Indicadores, Planogramas y la vista de Reposición para celular.
- Productos: botón "Importar catálogo". Se ocultan stock, ajuste y kardex, porque pertenecen al ERP o al POS.
- La app pide la cookie CSRF al iniciar, así que las acciones (tomar, resolver, importar) ya no fallan por CSRF.
