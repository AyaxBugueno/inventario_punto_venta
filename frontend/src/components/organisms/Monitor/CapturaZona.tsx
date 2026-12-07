// Captura de la góndola con SOLO la zona a corregir destacada.
// Usa la captura congelada que confirmó la alerta; si no existe, cae al último frame.
import { useEffect, useState } from "react";
import { Camera, ImageOff, Radio } from "lucide-react";
import { gondolaService, type SlotEstadoVivo } from "../../../services/gondola.service";
import { cx } from "../../ui";

const COLOR: Record<string, string> = {
  QUIEBRE: "border-red-500", QUIEBRE_PARCIAL: "border-amber-400",
  DESORDEN: "border-orange-400", MAL_UBICADO: "border-violet-400",
};

interface Props {
  alertaId: number;
  gondolaId: number;
  evidenciaEn: string | null;
  slot?: SlotEstadoVivo;
  tipo: string;
  alto?: string;
}

export const CapturaZona = ({ alertaId, gondolaId, evidenciaEn, slot, tipo, alto = "max-h-[55vh]" }: Props) => {
  const [usarEvidencia, setUsarEvidencia] = useState(!!evidenciaEn);
  const [tick, setTick] = useState(() => Date.now());
  const [error, setError] = useState(false);

  // Solo se refresca si NO hay captura congelada
  useEffect(() => {
    if (usarEvidencia) return;
    const t = setInterval(() => setTick(Date.now()), 3000);
    return () => clearInterval(t);
  }, [usarEvidencia]);

  const src = usarEvidencia ? gondolaService.getEvidenciaUrl(alertaId) : gondolaService.getFrameUrl(gondolaId, tick);
  const hora = evidenciaEn ? new Date(evidenciaEn).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";

  return (
    <div className="space-y-1.5">
      <div className="relative flex min-h-[200px] items-center justify-center overflow-hidden rounded-xl bg-slate-950">
        <div className="relative w-fit max-w-full">
          <img src={src} alt="Captura de la góndola"
            onLoad={() => setError(false)}
            onError={() => (usarEvidencia ? setUsarEvidencia(false) : setError(true))}
            className={cx("block w-auto max-w-full", alto, error && "hidden")} />
          {!error && slot && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <div className={cx("absolute rounded-md border-[3px] shadow-[0_0_0_9999px_rgba(2,6,23,0.55)]", COLOR[tipo] ?? COLOR.QUIEBRE)}
                style={{
                  left: `${slot.roi_x_min * 100}%`, top: `${slot.roi_y_min * 100}%`,
                  width: `${(slot.roi_x_max - slot.roi_x_min) * 100}%`, height: `${(slot.roi_y_max - slot.roi_y_min) * 100}%`,
                }}>
                <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-white px-1.5 py-0.5 text-[11px] font-bold text-slate-900">
                  Aquí · N{slot.nivel}-P{slot.posicion}
                </span>
              </div>
            </div>
          )}
        </div>
        {error && (
          <div className="flex flex-col items-center gap-2 p-6 text-center">
            <ImageOff className="h-7 w-7 text-slate-500" />
            <p className="text-sm font-semibold text-slate-200">Sin captura disponible</p>
            <p className="text-xs text-slate-400">Guíate por la góndola, el nivel y la posición.</p>
          </div>
        )}
      </div>
      {!error && (
        <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
          {usarEvidencia
            ? <><Camera className="h-3.5 w-3.5" /> Captura de la detección{hora ? ` · ${hora}` : ""}: es la imagen que confirmó la alerta.</>
            : <><Radio className="h-3.5 w-3.5" /> Imagen en vivo (esta alerta no tiene captura guardada).</>}
        </p>
      )}
    </div>
  );
};
