import { useRef, useState, type PointerEvent as RPE } from "react";
import { RotateCw, Save, SquarePen, X } from "lucide-react";
import {
  planoService, type AlertaPriorizada, type EstadoZona, type GondolaMapa,
  type NivelCriticidad, type PlanoMapa,
} from "../../../services/plano.service";
import type { GondolaMonitor } from "../../../services/gondola.service";
import { AccionesAlerta } from "../Monitor/AccionesAlerta";
import { FichaGondola } from "./FichaGondola";
import { mensajeError } from "../../../services/planograma.service";
import { useAuthStore } from "../../../store/useAuthStore";
import { COLUMNAS, ENTRADA, ROTULOS, TRAMOS, ZONAS, type TonoZona } from "../../../config/planoSala";

type Rect = { x: number; y: number; ancho: number; alto: number };

// Plano claro visto desde arriba: el color de cada cara de góndola es su peor zona.
const COLOR_GONDOLA: Record<EstadoZona, string> = {
  OK: "border-slate-400 bg-white text-slate-700",
  QUIEBRE: "border-red-500 bg-red-500 text-white",
  QUIEBRE_PARCIAL: "border-amber-500 bg-amber-400 text-amber-950",
  DESORDEN: "border-orange-500 bg-orange-400 text-white",
  MAL_UBICADO: "border-violet-500 bg-violet-500 text-white",
};
const TONO_ZONA: Record<TonoZona, string> = {
  carne: "bg-rose-100 border-rose-300 text-rose-900",
  fresco: "bg-lime-100 border-lime-300 text-lime-900",
  frio: "bg-sky-100 border-sky-300 text-sky-900",
  pan: "bg-amber-100 border-amber-300 text-amber-900",
  servicio: "bg-slate-200 border-slate-300 text-slate-600",
  caja: "bg-white border-slate-300 text-slate-600",
};
const pct = (v: number) => `${v * 100}%`;
const CHIP_NIVEL: Record<NivelCriticidad, string> = {
  CRITICA: "bg-red-600 text-white",
  ALTA: "bg-orange-500 text-white",
  MEDIA: "bg-amber-400 text-slate-900",
  BAJA: "bg-slate-300 text-slate-700",
};
const TEXTO_TIPO: Record<EstadoZona, string> = {
  OK: "Correcto", QUIEBRE: "Quiebre de exhibición", QUIEBRE_PARCIAL: "Facing insuficiente",
  DESORDEN: "Desorden", MAL_UBICADO: "Mal ubicado",
};
const NIVELES: NivelCriticidad[] = ["CRITICA", "ALTA", "MEDIA", "BAJA"];

const duracion = (min: number) => (min < 60 ? `${Math.floor(min)} min` : `${Math.floor(min / 60)} h ${Math.floor(min % 60)} min`);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// Vista Mapa del módulo Sala: plano cenital con el estado de cada góndola. Al elegir una góndola,
// el panel lateral muestra su ficha y sus alertas; sin selección, las alertas de toda la sala.
export const MapaSala = ({ datos, alertas, monitor, recargar }: {
  datos: PlanoMapa | null; alertas: AlertaPriorizada[]; monitor: GondolaMonitor[] | null; recargar: () => void;
}) => {
  const esAdmin = useAuthStore((s) => s.user?.rol) === "ADMIN";
  const [seleccion, setSeleccion] = useState<number | null>(null);
  const [editando, setEditando] = useState(false);
  const [local, setLocal] = useState<Record<number, Rect>>({});
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mapaRef = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ id: number; dx: number; dy: number } | null>(null);

  const rect = (g: GondolaMapa): Rect => local[g.id] ?? g;

  // ---- edición: arrastrar y rotar
  const alPresionar = (e: RPE<HTMLDivElement>, g: GondolaMapa) => {
    setSeleccion(g.id);
    if (!editando || !mapaRef.current) return;
    const caja = mapaRef.current.getBoundingClientRect();
    const r = rect(g);
    arrastre.current = { id: g.id, dx: (e.clientX - caja.left) / caja.width - r.x, dy: (e.clientY - caja.top) / caja.height - r.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const alMover = (e: RPE<HTMLDivElement>, g: GondolaMapa) => {
    const a = arrastre.current;
    if (!a || a.id !== g.id || !mapaRef.current) return;
    const caja = mapaRef.current.getBoundingClientRect();
    const r = rect(g);
    const x = clamp((e.clientX - caja.left) / caja.width - a.dx, 0, 1 - r.ancho);
    const y = clamp((e.clientY - caja.top) / caja.height - a.dy, 0, 1 - r.alto);
    setLocal((l) => ({ ...l, [g.id]: { ...r, x, y } }));
  };
  const rotar = () => {
    const g = datos?.gondolas.find((q) => q.id === seleccion);
    if (!g || !datos?.plano) return;
    const r = rect(g);
    // Se intercambian ancho y alto en metros reales para que gire de verdad, no solo se deforme.
    const k = datos.plano.ancho_m / datos.plano.alto_m;
    const ancho = r.alto / k, alto = r.ancho * k;
    setLocal((l) => ({ ...l, [g.id]: { x: clamp(r.x, 0, 1 - ancho), y: clamp(r.y, 0, 1 - alto), ancho, alto } }));
  };
  const cancelar = () => { setEditando(false); setLocal({}); };
  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      await planoService.guardarUbicaciones(Object.entries(local).map(([id, r]) => ({ gondola: Number(id), ...r })));
      setEditando(false);
      setLocal({});
      recargar();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setGuardando(false);
    }
  };

  // ---- derivados
  const gondolas = datos?.gondolas ?? [];
  const elegida = gondolas.find((g) => g.id === seleccion) ?? null;
  const fichaElegida = elegida ? monitor?.find((g) => g.id === elegida.id) ?? null : null;
  const visibles = elegida ? alertas.filter((a) => a.gondola === elegida.id) : alertas;
  const conteo = (n: NivelCriticidad) => alertas.filter((a) => a.nivel_criticidad === n).length;

  if (datos && !datos.plano) {
    return (
      <p className="py-20 text-center text-slate-500">
        Aún no hay un plano de la sala. Ejecuta <code className="rounded bg-slate-100 px-1.5 py-0.5">python manage.py preparar_plano</code> o usa la vista Lista.
      </p>
    );
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          <span className="font-semibold text-slate-700">{datos?.plano?.nombre ?? "Plano de la sala"}</span>
          {" · "}{gondolas.length} góndolas en el plano · {alertas.length} alertas abiertas · toca una góndola para ver su ficha
        </p>
        <div className="flex flex-wrap gap-2">
          {NIVELES.map((n) => (
            <span key={n} className={`rounded-md px-2.5 py-1 text-xs font-semibold ${CHIP_NIVEL[n]}`}>
              {n === "CRITICA" ? "Crítica" : n[0] + n.slice(1).toLowerCase()} {conteo(n)}
            </span>
          ))}
          {esAdmin && !editando && (
            <button onClick={() => setEditando(true)} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <SquarePen className="h-3.5 w-3.5" /> Editar plano
            </button>
          )}
          {editando && (
            <>
              <button onClick={rotar} disabled={!elegida} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                <RotateCw className="h-3.5 w-3.5" /> Rotar
              </button>
              <button onClick={cancelar} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <X className="h-3.5 w-3.5" /> Cancelar
              </button>
              <button onClick={() => void guardar()} disabled={guardando || !Object.keys(local).length} className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-40">
                <Save className="h-3.5 w-3.5" /> Guardar plano
              </button>
            </>
          )}
        </div>
      </div>

      {error && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_400px]">
        {/* Mapa */}
        <div
          ref={mapaRef}
          onPointerUp={() => (arrastre.current = null)}
          className="relative w-full touch-none select-none overflow-hidden rounded-xl border-4 border-slate-300 bg-slate-50"
          style={{ aspectRatio: datos?.plano ? datos.plano.ancho_m / datos.plano.alto_m : 5 / 3 }}
          onClick={(e) => e.target === e.currentTarget && setSeleccion(null)}
        >
          {/* Piso con baldosas */}
          <div className="pointer-events-none absolute inset-0 opacity-60 dark:opacity-10"
            style={{ backgroundImage: "linear-gradient(#e2e8f0 1px, transparent 1px), linear-gradient(90deg, #e2e8f0 1px, transparent 1px)", backgroundSize: "2.5% 4.17%" }} />

          {/* Secciones perimetrales */}
          {ZONAS.map((z) => (
            <div key={z.nombre} className={`pointer-events-none absolute flex flex-col items-center justify-center rounded-md border text-center ${TONO_ZONA[z.tono]}`}
              style={{ left: pct(z.x), top: pct(z.y), width: pct(z.ancho), height: pct(z.alto) }}>
              <span className="px-1 text-[11px] font-semibold leading-tight">{z.nombre}</span>
              {z.detalle && <span className="text-[9px] opacity-70">{z.detalle}</span>}
              {z.tono === "caja" && (
                <div className="absolute inset-x-[6%] bottom-[12%] flex justify-between">
                  {Array.from({ length: 6 }, (_, i) => <span key={i} className="h-2 w-[10%] rounded-sm bg-slate-300" />)}
                </div>
              )}
            </div>
          ))}

          {/* Entrada */}
          <div className="pointer-events-none absolute flex items-center justify-center gap-1 rounded-md border-2 border-dashed border-slate-400 text-[11px] font-semibold text-slate-600"
            style={{ left: pct(ENTRADA.x), top: pct(ENTRADA.y), width: pct(ENTRADA.ancho), height: pct(ENTRADA.alto) }}>
            ↑ Entrada / salida
          </div>

          {/* Columnas de estantería (fondo de las caras de góndola) */}
          {COLUMNAS.map((c, i) => TRAMOS.map((t, j) => (
            <div key={`${i}-${j}`} className="pointer-events-none absolute rounded-sm bg-slate-300/70"
              style={{ left: pct(c.x), top: pct(t.y), width: pct(c.ancho), height: pct(t.alto) }} />
          )))}

          {/* Rótulos de pasillo */}
          {ROTULOS.map((r) => (
            <div key={r.numero} className="pointer-events-none absolute flex flex-col items-center text-center"
              style={{ left: pct(r.x), top: "13.2%", width: pct(r.ancho) }}>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-white">P{r.numero}</span>
              <span className="mt-0.5 text-[9px] font-medium leading-tight text-slate-600">{r.nombre}</span>
            </div>
          ))}

          {gondolas.map((g) => {
            const r = rect(g);
            const sel = g.id === seleccion;
            const sinSenal = !g.con_senal;
            return (
              <div
                key={g.id}
                onPointerDown={(e) => alPresionar(e, g)}
                onPointerMove={(e) => alMover(e, g)}
                title={`${g.codigo} · ${g.nombre}`}
                className={`absolute flex flex-col items-center justify-center rounded-sm border-2 text-center shadow-sm transition-colors ${COLOR_GONDOLA[g.estado_peor]} ${sinSenal ? "opacity-60" : ""} ${sel ? "ring-2 ring-slate-900 ring-offset-1" : ""} ${editando ? "cursor-move" : "cursor-pointer"} ${g.nivel_max === "CRITICA" && !editando ? "animate-pulse" : ""}`}
                style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.ancho * 100}%`, height: `${r.alto * 100}%` }}
              >
                <span className="text-[10px] font-bold leading-none [writing-mode:vertical-rl] rotate-180">{g.codigo}</span>
                {g.alertas_activas > 0 && (
                  <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {g.alertas_activas}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Gestor de alertas */}
        <aside className="space-y-4">
          {elegida && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Góndola seleccionada</p>
                <button className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900" onClick={() => setSeleccion(null)}>
                  <X className="h-3.5 w-3.5" /> Cerrar
                </button>
              </div>
              {fichaElegida ? <FichaGondola g={fichaElegida} /> : <p className="text-sm text-slate-500">Cargando…</p>}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 className="text-sm font-semibold text-slate-900">
                {elegida ? `Alertas abiertas de ${elegida.codigo}` : "Alertas de la sala, de más a menos crítica"} ({visibles.length})
              </h2>
              {elegida && <button className="text-xs font-semibold text-slate-600 hover:underline" onClick={() => setSeleccion(null)}>Ver todas</button>}
            </div>

            {visibles.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
                {elegida ? "Esta góndola cumple su planograma." : "Sin alertas abiertas. Todo en orden."}
              </p>
            ) : (
              <ul className={`space-y-2 overflow-y-auto pr-1 ${elegida ? "max-h-[45vh]" : "max-h-[70vh]"}`}>
                {visibles.map((a) => (
                  <li key={a.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center gap-2">
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${CHIP_NIVEL[a.nivel_criticidad]}`}>{a.puntaje.toFixed(0)}</span>
                      <span className="text-sm font-semibold text-slate-800">{TEXTO_TIPO[a.tipo]}</span>
                    </div>
                    <p className="mt-1 truncate text-sm text-slate-700" title={a.producto_nombre}>{a.producto_nombre}</p>
                    <p className="text-xs text-slate-500">
                      {!elegida && <><button className="font-semibold text-slate-700 hover:underline" onClick={() => setSeleccion(a.gondola)}>{a.gondola_codigo}</button>{" · "}</>}
                      nivel {a.nivel_slot}, posición {a.posicion_slot} · hace {duracion(a.minutos_abierta)}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                      <span className="mr-auto text-[11px] text-slate-500">
                        {a.sin_stock_en ? "Sin stock en bodega · avisar a compras"
                          : a.estado === "EN_REPOSICION" ? `En reposición${a.tomada_por_nombre ? ` · ${a.tomada_por_nombre}` : ""}` : "Pendiente"}
                      </span>
                      <AccionesAlerta id={a.id} estado={a.estado} onCambio={recargar} modo="supervision" />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </>
  );
};
