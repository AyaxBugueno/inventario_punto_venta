// Muestra la captura que confirmó una alerta, con la zona destacada
import { X } from "lucide-react";
import type { AlertaPriorizada } from "../../../services/plano.service";
import type { SlotEstadoVivo } from "../../../services/gondola.service";
import { CapturaZona } from "./CapturaZona";
import { EstadoChip, TEXTO_ACCION, type EstadoZona, type TipoAlerta } from "../../ui";

export const EvidenciaModal = ({ alerta: a, slot, onClose }: { alerta: AlertaPriorizada | null; slot?: SlotEstadoVivo; onClose: () => void }) => {
  if (!a) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">{TEXTO_ACCION[a.tipo as TipoAlerta]} · {a.producto_nombre}</p>
            <p className="text-xs text-slate-500">{a.gondola_codigo} · Nivel {a.nivel_slot} · Posición {a.posicion_slot}</p>
          </div>
          <div className="flex items-center gap-2">
            <EstadoChip estado={a.tipo as EstadoZona} />
            <button onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"><X className="h-5 w-5" /></button>
          </div>
        </div>
        <div className="p-4">
          <CapturaZona alertaId={a.id} gondolaId={a.gondola} evidenciaEn={a.evidencia_en} slot={slot} tipo={a.tipo} alto="max-h-[65vh]" />
        </div>
      </div>
    </div>
  );
};
