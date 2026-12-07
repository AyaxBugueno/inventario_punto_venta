import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { TriangleAlert } from "lucide-react";
import type { Zona } from "./usePlanogramaEditor";
import {
  ASAS,
  LADO_MINIMO,
  alto,
  ancho,
  desdeEsquinas,
  imantarMovimiento,
  imantarRedimension,
  mover,
  redimensionar,
  redondear,
  type Asa,
  type Rect,
} from "./geometry";

interface Props {
  zonas: Zona[];
  seleccionUid: string | null;
  /** Texto corto de cada zona, p. ej. "N1·P2". */
  etiquetas: Record<string, string>;
  /** Zonas que se pisan con otra. */
  conSolape: ReadonlySet<string>;
  imagenUrl: string | null;
  /** Ancho / alto del frame. */
  aspecto: number;
  imanes: boolean;
  cuadricula: boolean;
  onSeleccionar: (uid: string | null) => void;
  /** Se llama una vez al empezar a mover/redimensionar (un arrastre = un paso de deshacer). */
  onGestoInicio: () => void;
  onCambiar: (uid: string, rect: Rect) => void;
  onDibujar: (rect: Rect) => void;
}

type Gesto =
  | { tipo: "mover"; uid: string; rect0: Rect; px: number; py: number; iniciado: boolean }
  | { tipo: "redim"; uid: string; asa: Asa; rect0: Rect; px: number; py: number; iniciado: boolean }
  | { tipo: "dibujar"; ax: number; ay: number };

const POSICION_ASA: Record<Asa, [number, number]> = {
  nw: [0, 0], n: [50, 0], ne: [100, 0], e: [100, 50],
  se: [100, 100], s: [50, 100], sw: [0, 100], w: [0, 50],
};
const CURSOR_ASA: Record<Asa, string> = {
  nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize",
  n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize",
};

const UMBRAL_ARRASTRE_PX = 3;
const ALTO_RESERVADO_PX = 250; // cabecera + barra de herramientas

/** Mismo producto → mismo color: permite ubicar a simple vista qué zona es cuál. */
function colorDe(z: Zona) {
  if (z.productoId === null) return { borde: "hsl(0 72% 51%)", fondo: "hsl(0 72% 51% / 0.12)" };
  const h = (z.productoId * 47) % 360;
  return { borde: `hsl(${h} 75% 42%)`, fondo: `hsl(${h} 75% 50% / 0.2)` };
}

export function PlanogramaCanvas({
  zonas, seleccionUid, etiquetas, conSolape, imagenUrl, aspecto, imanes, cuadricula,
  onSeleccionar, onGestoInicio, onCambiar, onDibujar,
}: Props) {
  const contenedorRef = useRef<HTMLDivElement>(null);
  const gestoRef = useRef<Gesto | null>(null);
  const [tam, setTam] = useState({ w: 0, h: 0 });
  const [previa, setPrevia] = useState<Rect | null>(null);

  // El lienzo se ajusta al espacio disponible conservando la proporción real del frame.
  useEffect(() => {
    const el = contenedorRef.current;
    if (!el) return;
    const medir = () => {
      const altoMax = Math.max(360, window.innerHeight - ALTO_RESERVADO_PX);
      const w = Math.floor(Math.min(el.clientWidth, altoMax * aspecto));
      setTam({ w, h: Math.floor(w / aspecto) });
    };
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    window.addEventListener("resize", medir);
    return () => {
      obs.disconnect();
      window.removeEventListener("resize", medir);
    };
  }, [aspecto]);

  const normalizar = (e: ReactPointerEvent<HTMLDivElement>) => {
    const caja = e.currentTarget.getBoundingClientRect();
    return {
      nx: (e.clientX - caja.left) / caja.width,
      ny: (e.clientY - caja.top) / caja.height,
      caja,
    };
  };

  const alPresionar = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const destino = e.target as HTMLElement;
    const asaEl = destino.closest<HTMLElement>("[data-asa]");
    const zonaEl = destino.closest<HTMLElement>("[data-uid]");
    const { nx, ny } = normalizar(e);
    e.currentTarget.setPointerCapture(e.pointerId);

    if (asaEl && zonaEl) {
      const z = zonas.find((q) => q.uid === zonaEl.dataset.uid);
      if (!z) return;
      onSeleccionar(z.uid);
      gestoRef.current = {
        tipo: "redim", uid: z.uid, asa: asaEl.dataset.asa as Asa,
        rect0: { x0: z.x0, y0: z.y0, x1: z.x1, y1: z.y1 }, px: e.clientX, py: e.clientY, iniciado: false,
      };
    } else if (zonaEl) {
      const z = zonas.find((q) => q.uid === zonaEl.dataset.uid);
      if (!z) return;
      onSeleccionar(z.uid);
      gestoRef.current = {
        tipo: "mover", uid: z.uid,
        rect0: { x0: z.x0, y0: z.y0, x1: z.x1, y1: z.y1 }, px: e.clientX, py: e.clientY, iniciado: false,
      };
    } else {
      onSeleccionar(null);
      gestoRef.current = { tipo: "dibujar", ax: nx, ay: ny };
    }
  };

  const alMover = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gestoRef.current;
    if (!g) return;
    const { nx, ny, caja } = normalizar(e);

    if (g.tipo === "dibujar") {
      setPrevia(desdeEsquinas(g.ax, g.ay, nx, ny));
      return;
    }

    const dxPx = e.clientX - g.px;
    const dyPx = e.clientY - g.py;
    if (!g.iniciado) {
      if (Math.abs(dxPx) + Math.abs(dyPx) < UMBRAL_ARRASTRE_PX) return; // fue un clic, no un arrastre
      g.iniciado = true;
      onGestoInicio();
    }

    const dx = dxPx / caja.width;
    const dy = dyPx / caja.height;
    const otras = zonas.filter((z) => z.uid !== g.uid);
    const usarImanes = imanes && !e.altKey; // Alt = desactivar el imán momentáneamente
    const rectas: Rect[] = otras;

    let r: Rect;
    if (g.tipo === "mover") {
      r = mover(g.rect0, dx, dy);
      if (usarImanes) r = imantarMovimiento(r, rectas);
    } else {
      r = redimensionar(g.rect0, g.asa, dx, dy);
      if (usarImanes) r = imantarRedimension(r, g.asa, rectas);
    }
    onCambiar(g.uid, {
      x0: redondear(r.x0), y0: redondear(r.y0), x1: redondear(r.x1), y1: redondear(r.y1),
    });
  };

  const terminar = (e: ReactPointerEvent<HTMLDivElement>, cancelado: boolean) => {
    const g = gestoRef.current;
    gestoRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (g?.tipo === "dibujar" && previa && !cancelado) {
      // Ignora clics sueltos o trazos diminutos.
      if (ancho(previa) >= LADO_MINIMO * 1.5 && alto(previa) >= LADO_MINIMO * 1.5) {
        onDibujar({
          x0: redondear(previa.x0), y0: redondear(previa.y0),
          x1: redondear(previa.x1), y1: redondear(previa.y1),
        });
      }
    }
    setPrevia(null);
  };

  const orden = [...zonas].sort((a, b) => Number(a.uid === seleccionUid) - Number(b.uid === seleccionUid));

  return (
    <div ref={contenedorRef} className="w-full flex justify-center">
      <div
        className="relative select-none overflow-visible rounded-lg border border-slate-300 bg-slate-200 shadow-inner"
        style={{ width: tam.w || "100%", height: tam.h || 400, touchAction: "none", cursor: "crosshair" }}
        onPointerDown={alPresionar}
        onPointerMove={alMover}
        onPointerUp={(e) => terminar(e, false)}
        onPointerCancel={(e) => terminar(e, true)}
      >
        {imagenUrl ? (
          <img
            src={imagenUrl}
            alt="Último frame de la cámara"
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full rounded-lg object-fill"
          />
        ) : (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg bg-gradient-to-br from-slate-100 to-slate-300 p-6 text-center text-sm text-slate-500">
            Aún no hay imagen de la cámara. Puedes dibujar las zonas igualmente; cuando la cámara envíe una imagen, pulsa «Actualizar imagen».
          </div>
        )}

        {cuadricula && (
          <div
            className="pointer-events-none absolute inset-0 rounded-lg"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(255,255,255,.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,.45) 1px, transparent 1px)",
              backgroundSize: "10% 10%",
            }}
          />
        )}

        {orden.map((z) => {
          const { borde, fondo } = colorDe(z);
          const seleccionada = z.uid === seleccionUid;
          const solapa = conSolape.has(z.uid);
          return (
            <div
              key={z.uid}
              data-uid={z.uid}
              className="absolute"
              style={{
                left: `${z.x0 * 100}%`,
                top: `${z.y0 * 100}%`,
                width: `${(z.x1 - z.x0) * 100}%`,
                height: `${(z.y1 - z.y0) * 100}%`,
                border: `${seleccionada ? 3 : 2}px ${z.productoId === null || solapa ? "dashed" : "solid"} ${solapa ? "hsl(28 95% 50%)" : borde}`,
                background: fondo,
                cursor: "move",
                zIndex: seleccionada ? 20 : 10,
                boxShadow: seleccionada ? "0 0 0 2px rgba(255,255,255,.9), 0 4px 14px rgba(0,0,0,.3)" : undefined,
              }}
            >
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <span
                  className="m-0.5 inline-flex max-w-[calc(100%-4px)] items-center gap-1 rounded px-1 py-0.5 text-[11px] font-semibold leading-none text-white"
                  style={{ background: z.productoId === null ? "hsl(0 72% 51%)" : borde }}
                >
                  {solapa && <TriangleAlert className="h-3 w-3 shrink-0" />}
                  <span className="shrink-0">{etiquetas[z.uid]}</span>
                  <span className="truncate">{z.productoId === null ? "Sin producto" : z.productoNombre}</span>
                </span>
              </div>

              {seleccionada &&
                ASAS.map((asa) => (
                  <div
                    key={asa}
                    data-uid={z.uid}
                    data-asa={asa}
                    className="absolute h-3 w-3 rounded-sm border-2 bg-white"
                    style={{
                      left: `${POSICION_ASA[asa][0]}%`,
                      top: `${POSICION_ASA[asa][1]}%`,
                      transform: "translate(-50%, -50%)",
                      borderColor: borde,
                      cursor: CURSOR_ASA[asa],
                    }}
                  />
                ))}
            </div>
          );
        })}

        {previa && (
          <div
            className="pointer-events-none absolute z-30 border-2 border-dashed border-blue-600 bg-blue-500/20"
            style={{
              left: `${previa.x0 * 100}%`,
              top: `${previa.y0 * 100}%`,
              width: `${ancho(previa) * 100}%`,
              height: `${alto(previa) * 100}%`,
            }}
          />
        )}

        {zonas.length === 0 && !previa && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
            <span className="rounded-full bg-slate-900/80 px-4 py-2 text-sm text-white">
              Arrastra sobre la imagen para dibujar la primera zona
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
