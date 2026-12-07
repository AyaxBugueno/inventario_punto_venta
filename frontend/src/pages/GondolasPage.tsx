// Listado de góndolas monitoreadas
import { Link } from "react-router-dom";
import { Map as MapIcon, PencilRuler, Radio, ScanEye, Video } from "lucide-react";
import { MainTemplate } from "../components/templates/MainTemplate";
import { Card, Chip, EstadoChip, Vacio, cx, claseBoton, PUNTO_ESTADO, type EstadoZona } from "../components/ui";
import { usePolling, peorEstado } from "../hooks/polling/usePolling";
import { gondolaService } from "../services/gondola.service";

const SEG_SIN_SENAL = 10;
const ORDEN: EstadoZona[] = ["QUIEBRE", "MAL_UBICADO", "QUIEBRE_PARCIAL", "DESORDEN", "OK"];

export const GondolasPage = () => {
  const { datos } = usePolling(() => gondolaService.getGondolas(), 4000);

  return (
    <MainTemplate
      title="Góndolas"
      subtitle="Estado en vivo de cada góndola monitoreada"
      actions={
        <Link to="/mapa" className={claseBoton.secundario}>
          <MapIcon className="h-4 w-4" /> Ver en el mapa de sala
        </Link>
      }
    >
      {datos && datos.length === 0 && (
        <Card><Vacio icon={ScanEye} titulo="Aún no hay góndolas" texto="Registra las góndolas y sus cámaras para empezar a monitorear." /></Card>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(datos ?? []).map((g) => {
          const estados = g.slots.map((s) => (s.estado_vivo?.estado_actual || "OK") as EstadoZona);
          const peor = peorEstado(estados) as EstadoZona;
          const conteo = ORDEN.map((e) => ({ e, n: estados.filter((x) => x === e).length })).filter((x) => x.n);
          const senal = !!g.ultimo_latido && (Date.now() - new Date(g.ultimo_latido).getTime()) / 1000 < SEG_SIN_SENAL;
          return (
            <Card key={g.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-3 p-5">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-500">{g.codigo}</p>
                  <h3 className="truncate text-base font-semibold text-slate-900">{g.nombre}</h3>
                  <p className="text-xs text-slate-500">{g.categoria_nombre || "Sin categoría"} · {g.ubicacion}</p>
                </div>
                <Chip className={senal ? "bg-white text-slate-600 ring-slate-200" : "bg-slate-100 text-slate-400 ring-slate-200"}>
                  <span className={cx("h-1.5 w-1.5 rounded-full", senal ? "bg-marca-500" : "bg-slate-300")} /><Radio className="h-3 w-3" /> {senal ? "En línea" : "Sin señal"}
                </Chip>
              </div>

              <div className="space-y-3 px-5 pb-4">
                {g.slots.length ? (
                  <>
                    <div className="flex items-center justify-between">
                      <EstadoChip estado={peor} />
                      <span className="text-xs text-slate-500">{g.alertas_activas_count} alertas abiertas</span>
                    </div>
                    <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
                      {conteo.map(({ e, n }) => (
                        <div key={e} className={PUNTO_ESTADO[e]} style={{ width: `${(100 * n) / g.slots.length}%` }} />
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {g.slots.length} zonas · planograma v{g.planograma?.version ?? "—"}
                      {g.planograma?.tiene_borrador ? " · borrador en edición" : ""}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-slate-500">Esta góndola todavía no tiene planograma vigente.</p>
                )}
              </div>

              <div className="mt-auto flex gap-2 border-t border-slate-100 p-3">
                <Link to={`/gondolas/${g.id}`}
                  className={cx("flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold",
                    "bg-slate-900 text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900")}>
                  <Video className="h-4 w-4" /> Ver en vivo
                </Link>
                <Link to={`/gondolas/${g.id}/planograma`}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50">
                  <PencilRuler className="h-4 w-4" /> Planograma
                </Link>
              </div>
            </Card>
          );
        })}
      </div>
    </MainTemplate>
  );
};
