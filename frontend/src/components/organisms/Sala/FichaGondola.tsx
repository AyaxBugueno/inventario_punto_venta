// Ficha compacta de una góndola: estado en vivo, señal y accesos a la cámara y al planograma
import { Link } from "react-router-dom";
import { PencilRuler, Radio, Video } from "lucide-react";
import { Chip, EstadoChip, cx, PUNTO_ESTADO } from "../../ui";
import type { GondolaMonitor } from "../../../services/gondola.service";
import { resumenGondola } from "./resumen";

export const BarraZonas = ({ g }: { g: GondolaMonitor }) => {
  const { conteo } = resumenGondola(g);
  return (
    <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
      {conteo.map(({ e, n }) => (
        <div key={e} className={PUNTO_ESTADO[e]} style={{ width: `${(100 * n) / g.slots.length}%` }} />
      ))}
    </div>
  );
};

export const SenalChip = ({ senal }: { senal: boolean }) => (
  <Chip className={cx("shrink-0 whitespace-nowrap", senal ? "bg-white text-slate-600 ring-slate-200" : "bg-slate-100 text-slate-400 ring-slate-200")}>
    <span className={cx("h-1.5 w-1.5 rounded-full", senal ? "bg-marca-500" : "bg-slate-300")} />
    <Radio className="h-3 w-3" /> {senal ? "En línea" : "Sin señal"}
  </Chip>
);

export const AccesosGondola = ({ id }: { id: number }) => (
  <div className="flex gap-2">
    <Link to={`/gondolas/${id}`}
      className={cx("flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold",
        "bg-slate-900 text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900")}>
      <Video className="h-4 w-4" /> Ver en vivo
    </Link>
    <Link to={`/gondolas/${id}/planograma`}
      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50">
      <PencilRuler className="h-4 w-4" /> Planograma
    </Link>
  </div>
);

export const FichaGondola = ({ g }: { g: GondolaMonitor }) => {
  const { peor, senal } = resumenGondola(g);
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-500">{g.codigo}</p>
          <h3 className="truncate text-base font-semibold text-slate-900">{g.nombre}</h3>
          <p className="text-xs text-slate-500">{g.categoria_nombre || "Sin categoría"} · {g.ubicacion}</p>
        </div>
        <SenalChip senal={senal} />
      </div>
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
      <AccesosGondola id={g.id} />
    </div>
  );
};
