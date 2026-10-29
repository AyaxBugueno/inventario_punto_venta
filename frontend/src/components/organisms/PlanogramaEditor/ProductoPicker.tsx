import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { productoService } from "../../../services/producto.service";

export interface ProductoLite {
  id: number;
  nombre: string;
  codigo_serie: string;
  stock_actual: number;
}

interface Props {
  actual: { id: number; nombre: string; codigo: string } | null;
  /** Productos que ya tienen una zona en este planograma (solo para avisar). */
  usados: ReadonlySet<number>;
  onElegir: (p: ProductoLite) => void;
}

/** Buscador de productos con resultados en vivo. Incluye productos sin stock (justo el caso de un quiebre). */
export function ProductoPicker({ actual, usados, onElegir }: Props) {
  const [abierto, setAbierto] = useState(actual === null);
  const [q, setQ] = useState("");
  const [resultados, setResultados] = useState<ProductoLite[]>([]);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    const t = setTimeout(
      async () => {
        setCargando(true);
        try {
          const data = await productoService.getAll(1, { search: q.trim() || undefined, page_size: 8 });
          if (vigente) setResultados(data.results ?? data);
        } catch {
          if (vigente) setResultados([]);
        } finally {
          if (vigente) setCargando(false);
        }
      },
      q ? 250 : 0,
    );
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [q, abierto]);

  if (!abierto && actual) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-800">{actual.nombre}</p>
          <p className="text-xs text-slate-500">{actual.codigo}</p>
        </div>
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
        >
          Cambiar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar producto por nombre o código…"
          className="w-full rounded-md border border-slate-300 py-2 pl-8 pr-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-white">
        {cargando && resultados.length === 0 && <li className="px-3 py-2 text-xs text-slate-500">Buscando…</li>}
        {!cargando && resultados.length === 0 && (
          <li className="px-3 py-2 text-xs text-slate-500">Sin resultados.</li>
        )}
        {resultados.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => {
                onElegir(p);
                setAbierto(false);
                setQ("");
              }}
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-blue-50"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-800">{p.nombre}</span>
                <span className="block text-xs text-slate-500">
                  {p.codigo_serie}
                  {usados.has(p.id) && <span className="ml-2 text-amber-600">· ya está en otra zona</span>}
                </span>
              </span>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  p.stock_actual > 0 ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
                }`}
              >
                {p.stock_actual > 0 ? `Stock ${p.stock_actual}` : "Sin stock"}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {actual && (
        <button type="button" onClick={() => setAbierto(false)} className="text-xs text-slate-500 hover:underline">
          Cancelar
        </button>
      )}
    </div>
  );
}
