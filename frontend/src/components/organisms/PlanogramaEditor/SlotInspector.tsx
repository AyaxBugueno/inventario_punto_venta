import { Copy, Trash2 } from "lucide-react";
import type { Umbrales, Zona } from "./usePlanogramaEditor";
import { ProductoPicker, type ProductoLite } from "./ProductoPicker";
import { LADO_MINIMO, alto, ancho, clamp } from "./geometry";

const campo =
  "w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500";

const pct = (v: number) => Number((v * 100).toFixed(1));

// ------------------------------------------------------------------ detalle de la zona
interface InspectorProps {
  zona: Zona;
  etiqueta: string;
  usados: ReadonlySet<number>;
  /** Con `clave`, ediciones seguidas del mismo campo se agrupan en un solo paso de deshacer. */
  onCambiar: (parche: Partial<Zona>, clave?: string) => void;
  onEliminar: () => void;
  onDuplicar: () => void;
}

export function SlotInspector({ zona, etiqueta, usados, onCambiar, onEliminar, onDuplicar }: InspectorProps) {
  const numero = (v: string) => (v === "" ? NaN : Number(v));

  const setX = (v: number) => {
    if (!Number.isFinite(v)) return;
    const w = ancho(zona);
    const x0 = clamp(v / 100, 0, 1 - w);
    onCambiar({ x0, x1: x0 + w }, "pos-x");
  };
  const setY = (v: number) => {
    if (!Number.isFinite(v)) return;
    const h = alto(zona);
    const y0 = clamp(v / 100, 0, 1 - h);
    onCambiar({ y0, y1: y0 + h }, "pos-y");
  };
  const setAncho = (v: number) => {
    if (!Number.isFinite(v)) return;
    onCambiar({ x1: zona.x0 + clamp(v / 100, LADO_MINIMO, 1 - zona.x0) }, "pos-ancho");
  };
  const setAlto = (v: number) => {
    if (!Number.isFinite(v)) return;
    onCambiar({ y1: zona.y0 + clamp(v / 100, LADO_MINIMO, 1 - zona.y0) }, "pos-alto");
  };

  const elegirProducto = (p: ProductoLite) =>
    onCambiar({ productoId: p.id, productoNombre: p.nombre, productoCodigo: p.codigo_serie, stock: p.stock_actual });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-800">
          Zona <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{etiqueta}</span>
        </h3>
        <div className="flex gap-1">
          <button type="button" onClick={onDuplicar} title="Duplicar (Ctrl+D)"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            <Copy className="h-4 w-4" />
          </button>
          <button type="button" onClick={onEliminar} title="Eliminar (Supr)"
            className="rounded-md p-1.5 text-red-500 hover:bg-red-50">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium text-slate-600">Producto que debe estar aquí</label>
        <ProductoPicker
          key={zona.uid}
          actual={zona.productoId === null ? null : { id: zona.productoId, nombre: zona.productoNombre, codigo: zona.productoCodigo }}
          usados={usados}
          onElegir={elegirProducto}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600" title="Cuántas unidades caben a lo ancho en la góndola (informativo)">
            Frentes esperados
          </label>
          <input type="number" min={1} max={20} value={zona.facing} className={campo}
            onChange={(e) => onCambiar({ facing: clamp(Math.round(numero(e.target.value)) || 1, 1, 20) }, "facing")} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600" title="Con menos unidades visibles que esto se considera facing insuficiente">
            Mínimo visible
          </label>
          <input type="number" min={1} max={20} value={zona.minimo} className={campo}
            onChange={(e) => onCambiar({ minimo: clamp(Math.round(numero(e.target.value)) || 1, 1, 20) }, "minimo")} />
        </div>
      </div>

      <div>
        <p className="mb-1 text-xs font-medium text-slate-600">Qué ve la cámara en esta zona</p>
        <div className="grid grid-cols-2 gap-2">
          {([
            ["COMPLETA", "Profundidad completa", "Nivel alto, sin repisa encima"],
            ["FRONTAL", "Solo el frente", "Niveles bajos: el fondo no se ve"],
          ] as const).map(([valor, titulo, ayuda]) => (
            <button key={valor} type="button" onClick={() => onCambiar({ visibilidad: valor })}
              className={`rounded-md border px-2 py-1.5 text-left transition ${zona.visibilidad === valor
                ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}>
              <span className="block text-xs font-semibold">{titulo}</span>
              <span className={`block text-[11px] ${zona.visibilidad === valor ? "text-slate-300" : "text-slate-500"}`}>{ayuda}</span>
            </button>
          ))}
        </div>
        {zona.visibilidad === "FRONTAL" && (
          <p className="mt-1.5 text-[11px] text-slate-500">
            Un frente vacío puede ser producto hundido: al reponedor se le pide frentear primero y reponer solo si no queda atrás.
          </p>
        )}
      </div>

      <div>
        <p className="mb-1 text-xs font-medium text-slate-600">Posición y tamaño (% del frame)</p>
        <div className="grid grid-cols-2 gap-3">
          {([
            ["Izquierda", pct(zona.x0), setX],
            ["Arriba", pct(zona.y0), setY],
            ["Ancho", pct(ancho(zona)), setAncho],
            ["Alto", pct(alto(zona)), setAlto],
          ] as const).map(([nombre, valor, fn]) => (
            <label key={nombre} className="block">
              <span className="mb-0.5 block text-[11px] text-slate-500">{nombre}</span>
              <input type="number" step={0.5} min={0} max={100} value={valor} className={campo}
                onChange={(e) => fn(numero(e.target.value))} />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ lista de zonas
interface ListaProps {
  zonas: Zona[];
  etiquetas: Record<string, string>;
  seleccionUid: string | null;
  conSolape: ReadonlySet<string>;
  onSeleccionar: (uid: string) => void;
}

export function ListaZonas({ zonas, etiquetas, seleccionUid, conSolape, onSeleccionar }: ListaProps) {
  if (zonas.length === 0) {
    return <p className="text-sm text-slate-500">Todavía no hay zonas. Dibuja una arrastrando sobre la imagen.</p>;
  }
  const ordenadas = [...zonas].sort((a, b) => etiquetas[a.uid].localeCompare(etiquetas[b.uid], undefined, { numeric: true }));
  return (
    <ul className="space-y-1">
      {ordenadas.map((z) => (
        <li key={z.uid}>
          <button
            type="button"
            onClick={() => onSeleccionar(z.uid)}
            className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors ${
              z.uid === seleccionUid ? "bg-blue-50 ring-1 ring-blue-300" : "hover:bg-slate-50"
            }`}
          >
            <span className="w-12 shrink-0 rounded bg-slate-100 px-1 py-0.5 text-center text-[11px] font-semibold text-slate-600">
              {etiquetas[z.uid]}
            </span>
            <span className={`min-w-0 flex-1 truncate ${z.productoId === null ? "font-medium text-red-600" : "text-slate-800"}`}>
              {z.productoId === null ? "Sin producto asignado" : z.productoNombre}
            </span>
            {conSolape.has(z.uid) && <span title="Se pisa con otra zona" className="text-amber-500">⚠</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ sensibilidad
interface SensibilidadProps {
  umbrales: Umbrales;
  onCambiar: (u: Umbrales, clave: string) => void;
  /** Solo Administración / TI cambia la sensibilidad (afecta los falsos positivos) */
  bloqueado?: boolean;
}

export function PanelSensibilidad({ umbrales, onCambiar, bloqueado = false }: SensibilidadProps) {
  const fijar = (k: keyof Umbrales, v: string) =>
    onCambiar({ ...umbrales, [k]: clamp(Math.round(Number(v)) || 1, 1, 60) }, `umbral-${k}`);
  return (
    <details className="group rounded-md border border-slate-200">
      <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium text-slate-700">
        Sensibilidad de las alertas
      </summary>
      <div className="space-y-3 border-t border-slate-200 p-3">
        {bloqueado && (
          <p className="rounded bg-slate-50 px-2 py-1.5 text-[11px] text-slate-500">
            Ajuste técnico: solo Administración / TI puede cambiarlo.
          </p>
        )}
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Abrir alerta tras (lecturas seguidas)</span>
          <input type="number" min={1} max={60} value={umbrales.apertura} className={campo} disabled={bloqueado}
            onChange={(e) => fijar("apertura", e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Cerrarla tras (lecturas correctas)</span>
          <input type="number" min={1} max={60} value={umbrales.cierre} className={campo} disabled={bloqueado}
            onChange={(e) => fijar("cierre", e.target.value)} />
        </label>
        <p className="text-xs leading-relaxed text-slate-500">
          Una «lectura» es un análisis de la imagen de la cámara (en el prototipo, una por segundo de video; en sucursal, una cada 10 s). Valores altos evitan falsas
          alarmas; valores bajos avisan antes.
        </p>
      </div>
    </details>
  );
}
