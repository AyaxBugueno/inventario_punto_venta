// Vista Lista del módulo Sala: tarjetas de góndolas con buscador y filtros
import { useMemo, useState } from "react";
import { MapPinOff, ScanEye, Search } from "lucide-react";
import { Card, Chip, EstadoChip, Segmentado, Vacio } from "../../ui";
import type { GondolaMonitor } from "../../../services/gondola.service";
import { AccesosGondola, BarraZonas, SenalChip } from "./FichaGondola";
import { resumenGondola } from "./resumen";

type Filtro = "todas" | "alertas" | "sin_senal";

export const ListaGondolas = ({ gondolas, ubicadas }: { gondolas: GondolaMonitor[] | null; ubicadas: Set<number> | null }) => {
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [categoria, setCategoria] = useState("");

  const categorias = useMemo(
    () => [...new Set((gondolas ?? []).map((g) => g.categoria_nombre).filter(Boolean))].sort(),
    [gondolas],
  );
  const q = texto.trim().toLowerCase();
  const filas = (gondolas ?? []).filter((g) => {
    const r = resumenGondola(g);
    if (q && !`${g.codigo} ${g.nombre} ${g.categoria_nombre} ${g.ubicacion}`.toLowerCase().includes(q)) return false;
    if (categoria && g.categoria_nombre !== categoria) return false;
    if (filtro === "alertas" && !g.alertas_activas_count) return false;
    if (filtro === "sin_senal" && r.senal) return false;
    return true;
  });
  const n = (f: Filtro) => (gondolas ?? []).filter((g) =>
    f === "alertas" ? g.alertas_activas_count > 0 : f === "sin_senal" ? !resumenGondola(g).senal : true).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-w-60 flex-1 items-center gap-2 rounded-lg bg-white px-3 py-2 ring-1 ring-inset ring-slate-300 sm:max-w-sm">
          <Search className="h-4 w-4 text-slate-400" />
          <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por código, nombre o pasillo"
            className="w-full border-0 bg-transparent p-0 text-sm focus:ring-0" />
        </label>
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)}
          className="rounded-lg border-0 bg-white py-2 pl-3 pr-8 text-sm ring-1 ring-inset ring-slate-300">
          <option value="">Todas las categorías</option>
          {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <Segmentado<Filtro> valor={filtro} onChange={setFiltro} opciones={[
          { valor: "todas", texto: `Todas (${n("todas")})` },
          { valor: "alertas", texto: `Con alertas (${n("alertas")})` },
          { valor: "sin_senal", texto: `Sin señal (${n("sin_senal")})` },
        ]} />
      </div>

      {gondolas && filas.length === 0 && (
        <Card>
          <Vacio icon={ScanEye} titulo={gondolas.length ? "Ninguna góndola coincide" : "Aún no hay góndolas"}
            texto={gondolas.length ? "Prueba con otro texto o quita los filtros." : "Registra las góndolas y sus cámaras para empezar a monitorear."} />
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filas.map((g) => {
          const { peor, senal } = resumenGondola(g);
          return (
            <Card key={g.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-3 p-5">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-500">{g.codigo}</p>
                  <h3 className="truncate text-base font-semibold text-slate-900">{g.nombre}</h3>
                  <p className="text-xs text-slate-500">{g.categoria_nombre || "Sin categoría"} · {g.ubicacion}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <SenalChip senal={senal} />
                  {ubicadas && !ubicadas.has(g.id) && (
                    <span title="Todavía no está ubicada en el plano de la sala">
                      <Chip className="whitespace-nowrap bg-slate-50 text-slate-500 ring-slate-200"><MapPinOff className="h-3 w-3" /> Sin ubicar</Chip>
                    </span>
                  )}
                </div>
              </div>
              <div className="space-y-3 px-5 pb-4">
                {g.slots.length ? (
                  <>
                    <div className="flex items-center justify-between">
                      <EstadoChip estado={peor} />
                      <span className="text-xs text-slate-500">{g.alertas_activas_count} alertas abiertas</span>
                    </div>
                    <BarraZonas g={g} />
                    <p className="text-[11px] text-slate-500">
                      {g.slots.length} zonas · planograma v{g.planograma?.version ?? "—"}
                      {g.planograma?.tiene_borrador ? " · borrador en edición" : ""}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-slate-500">Esta góndola todavía no tiene planograma vigente.</p>
                )}
              </div>
              <div className="mt-auto border-t border-slate-100 p-3"><AccesosGondola id={g.id} /></div>
            </Card>
          );
        })}
      </div>
    </div>
  );
};
