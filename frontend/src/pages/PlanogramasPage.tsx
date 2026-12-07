// Planogramas: versión vigente de cada góndola y acceso al editor
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FilePenLine, PencilRuler, Search, X } from "lucide-react";
import { MainTemplate } from "../components/templates/MainTemplate";
import { Card, Chip, Segmentado, Vacio } from "../components/ui";
import { usePolling } from "../hooks/polling/usePolling";
import { gondolaService } from "../services/gondola.service";

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("es-CL", { day: "2-digit", month: "short", year: "numeric" }) : "—";

export const PlanogramasPage = () => {
  const { datos } = usePolling(() => gondolaService.getGondolas(), 15000);
  const [texto, setTexto] = useState("");
  const [categoria, setCategoria] = useState("");
  const [estado, setEstado] = useState<"" | "borrador" | "sin" | "alertas">("");

  const categorias = useMemo(
    () => [...new Set((datos ?? []).map((g) => g.categoria_nombre).filter(Boolean))].sort(),
    [datos],
  );
  const filtradas = (datos ?? []).filter((g) => {
    const q = texto.trim().toLowerCase();
    const okTexto = !q || [g.codigo, g.nombre, g.ubicacion, ...g.slots.map((z) => z.producto_nombre)]
      .some((v) => v?.toLowerCase().includes(q));
    const okCat = !categoria || g.categoria_nombre === categoria;
    const okEstado = !estado
      || (estado === "borrador" && g.planograma?.tiene_borrador)
      || (estado === "sin" && !g.planograma?.version)
      || (estado === "alertas" && g.alertas_activas_count > 0);
    return okTexto && okCat && okEstado;
  });

  return (
    <MainTemplate title="Planogramas"
      subtitle="Cada góndola tiene un planograma vigente. Los cambios se preparan en borrador y se publican cuando están listos.">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por código, nombre, pasillo o producto…"
            className="w-full rounded-lg border-0 bg-white py-2 pl-9 pr-9 text-sm text-slate-800 ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-slate-400" />
          {texto && (
            <button onClick={() => setTexto("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600 cursor-pointer"><X className="h-4 w-4" /></button>
          )}
        </div>
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)}
          className="rounded-lg border-0 bg-white py-2 pl-3 pr-8 text-sm text-slate-700 ring-1 ring-inset ring-slate-300">
          <option value="">Todas las categorías</option>
          {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <Segmentado valor={estado} onChange={setEstado} opciones={[
          { valor: "", texto: "Todas" }, { valor: "borrador", texto: "Con borrador" },
          { valor: "alertas", texto: "Con alertas" }, { valor: "sin", texto: "Sin planograma" },
        ]} />
        <span className="text-xs text-slate-500">{filtradas.length} de {datos?.length ?? 0}</span>
      </div>

      <Card className="overflow-hidden">
        {datos && filtradas.length === 0 ? (
          <Vacio icon={PencilRuler} titulo={datos.length ? "Ninguna góndola coincide con el filtro" : "No hay góndolas registradas"} />
        ) : (
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Góndola</th>
                <th className="px-3 py-3">Categoría</th>
                <th className="px-3 py-3 text-center">Versión vigente</th>
                <th className="px-3 py-3 text-center">Zonas</th>
                <th className="px-3 py-3">Publicado</th>
                <th className="px-5 py-3 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtradas.map((g) => (
                <tr key={g.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3">
                    <p className="font-semibold text-slate-900">{g.codigo} · {g.nombre}</p>
                    <p className="text-xs text-slate-500">{g.ubicacion}</p>
                  </td>
                  <td className="px-3 py-3 text-slate-600">{g.categoria_nombre || "—"}</td>
                  <td className="px-3 py-3 text-center">
                    {g.planograma?.version ? <Chip className="bg-slate-100 text-slate-700 ring-slate-200">v{g.planograma.version}</Chip> : <span className="text-xs text-slate-400">Sin planograma</span>}
                    {g.planograma?.tiene_borrador && <p className="mt-1 text-[11px] font-medium text-amber-700">Borrador en edición</p>}
                  </td>
                  <td className="px-3 py-3 text-center text-slate-700">{g.slots.length}</td>
                  <td className="px-3 py-3 text-slate-600">{fecha(g.planograma?.publicado_en ?? null)}</td>
                  <td className="px-5 py-3 text-right">
                    <Link to={`/gondolas/${g.id}/planograma`}
                      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50">
                      <FilePenLine className="h-3.5 w-3.5" /> Editar
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </MainTemplate>
  );
};
