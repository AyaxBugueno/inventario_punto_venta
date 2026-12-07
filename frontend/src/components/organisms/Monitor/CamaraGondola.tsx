// Imagen en vivo de la góndola (video del worker o último frame analizado) con las zonas del planograma
import { useEffect, useState } from "react";
import { Eye, EyeOff, ScanSearch, VideoOff } from "lucide-react";
import { gondolaService, type GondolaMonitor } from "../../../services/gondola.service";
import { cx, TEXTO_ESTADO, type EstadoZona } from "../../ui";

// Video en vivo (MJPEG) que emite el worker: /stream con las cajas del modelo y /stream_limpio sin ellas.
// Si no responde, se usa el último frame por polling.
const STREAM_URL: string = import.meta.env.VITE_STREAM_URL ?? "http://localhost:8765/stream";
const STREAM_LIMPIO_URL = STREAM_URL.replace(/\/stream$/, "/stream_limpio");

const COLOR_ROI: Record<EstadoZona, string> = {
  OK: "border-marca-400 bg-marca-400/10",
  QUIEBRE: "border-red-500 bg-red-500/25",
  QUIEBRE_PARCIAL: "border-amber-400 bg-amber-400/20",
  DESORDEN: "border-orange-400 bg-orange-400/20",
  MAL_UBICADO: "border-violet-400 bg-violet-400/25",
};

export const CamaraGondola = ({ gondola, usarVideo = true }: { gondola: GondolaMonitor; usarVideo?: boolean }) => {
  const [tick, setTick] = useState(() => Date.now());
  const [error, setError] = useState(false);
  const [stream, setStream] = useState(usarVideo);
  const [zonas, setZonas] = useState(true);
  const [cajas, setCajas] = useState(false); // por defecto: video limpio, sin cajas de YOLO

  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (stream || !usarVideo) return;
    const t = setTimeout(() => setStream(true), 5000);
    return () => clearTimeout(t);
  }, [stream, usarVideo]);

  return (
    <div className="space-y-2">
      <div className="relative flex min-h-[320px] w-full items-center justify-center overflow-hidden rounded-xl bg-slate-950">
        <div className="relative w-fit max-w-full">
          <img
            src={stream ? (cajas ? STREAM_URL : STREAM_LIMPIO_URL) : gondolaService.getFrameUrl(gondola.id, tick)}
            alt={`Imagen en vivo de ${gondola.codigo}`}
            onLoad={() => setError(false)}
            onError={() => { setError(true); setStream(false); }}
            className={cx("block max-h-[62vh] w-auto max-w-full", error && "hidden")}
          />
          {zonas && !error && (
            <div className="pointer-events-none absolute inset-0">
              {gondola.slots.map((s) => {
                const e = (s.estado_vivo?.estado_actual || "OK") as EstadoZona;
                return (
                  <div key={s.id} className={cx("absolute rounded border-2 border-dashed", COLOR_ROI[e])}
                    style={{
                      left: `${s.roi_x_min * 100}%`, top: `${s.roi_y_min * 100}%`,
                      width: `${(s.roi_x_max - s.roi_x_min) * 100}%`, height: `${(s.roi_y_max - s.roi_y_min) * 100}%`,
                    }}>
                    <span className="absolute left-0 top-0 rounded-br bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      N{s.nivel}-P{s.posicion} · {s.estado_vivo?.facing_detectado ?? 0}/{s.facing_esperado} · {TEXTO_ESTADO[e]}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {error && (
          <div className="flex flex-col items-center gap-2 p-8 text-center">
            <VideoOff className="h-8 w-8 text-slate-500" />
            <p className="text-sm font-semibold text-slate-200">Sin imagen de la cámara</p>
            <p className="max-w-xs text-xs text-slate-400">El nodo de la sucursal todavía no envía imágenes de esta góndola.</p>
          </div>
        )}
        <div className="absolute right-3 top-3 flex gap-2">
          <button onClick={() => setCajas(!cajas)} title="Mostrar u ocultar las cajas que dibuja el modelo"
            className={cx("inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold backdrop-blur cursor-pointer",
              cajas ? "bg-white text-slate-900" : "bg-black/60 text-white hover:bg-black/75")}>
            <ScanSearch className="h-3.5 w-3.5" /> Detecciones
          </button>
          <button onClick={() => setZonas(!zonas)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black/60 px-2.5 py-1.5 text-xs font-semibold text-white backdrop-blur hover:bg-black/75 cursor-pointer">
            {zonas ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {zonas ? "Ocultar zonas" : "Ver zonas"}
          </button>
        </div>
      </div>
      <p className="text-xs text-slate-500">
        Video en vivo de la cámara. Las zonas punteadas son el planograma vigente; con «Detecciones» se ven además las cajas del modelo.
      </p>
    </div>
  );
};
