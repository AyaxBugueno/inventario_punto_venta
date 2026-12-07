// Importa el catálogo de productos desde un CSV exportado del ERP (sin conexión directa al ERP)
import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload, X } from "lucide-react";
import { indicadoresService, type ResultadoImportacion } from "../../../services/indicadores.service";
import { mensajeError } from "../../../services/planograma.service";
import { Boton, Chip, clp } from "../../ui";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onImportado: () => void;
}

const COLOR_ACCION: Record<string, string> = {
  NUEVO: "bg-marca-50 text-marca-800 ring-marca-200",
  ACTUALIZA: "bg-sky-50 text-sky-800 ring-sky-200",
  SIN_CAMBIOS: "bg-slate-100 text-slate-600 ring-slate-200",
};

export const ImportarCatalogoModal = ({ isOpen, onClose, onImportado }: Props) => {
  const input = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [res, setRes] = useState<ResultadoImportacion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  if (!isOpen) return null;

  const cerrar = () => { setArchivo(null); setRes(null); setError(null); onClose(); };

  const procesar = async (f: File, confirmar: boolean) => {
    setCargando(true); setError(null);
    try {
      const r = await indicadoresService.importarCatalogo(f, confirmar);
      setRes(r);
      if (r.confirmado) onImportado();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Importar catálogo de productos</h2>
            <p className="text-xs text-slate-500">Sube el maestro de productos exportado desde el ERP, en formato CSV.</p>
          </div>
          <button onClick={cerrar} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"><X className="h-5 w-5" /></button>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 py-5">
          {!res?.confirmado && (
            <button onClick={() => input.current?.click()}
              className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 py-8 text-center hover:border-slate-400 hover:bg-slate-50 cursor-pointer">
              <FileSpreadsheet className="h-8 w-8 text-slate-500" />
              <p className="text-sm font-semibold text-slate-800">{archivo ? archivo.name : "Seleccionar archivo CSV"}</p>
              <p className="max-w-md text-xs text-slate-500">
                Columnas mínimas: <strong>SKU</strong> (o código) y <strong>nombre</strong>. Opcionales: categoría y precio.
                Separador “;” o “,”. Desde Excel: Guardar como → CSV.
              </p>
            </button>
          )}
          <input ref={input} type="file" accept=".csv,text/csv" className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) { setArchivo(f); setRes(null); procesar(f, false); }
            }} />

          {error && (
            <div className="flex gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</div>
          )}

          {res && (
            <>
              {res.confirmado && (
                <div className="flex items-center gap-2 rounded-lg bg-marca-50 p-3 text-sm font-medium text-marca-800">
                  <CheckCircle2 className="h-5 w-5" /> Catálogo actualizado. El stock no se modificó.
                </div>
              )}
              <div className="grid grid-cols-4 gap-2 text-center">
                {[["Nuevos", res.nuevos], ["Actualizados", res.actualizados], ["Sin cambios", res.sin_cambios], ["Con error", res.total_errores]].map(([k, v]) => (
                  <div key={String(k)} className="rounded-xl bg-slate-50 py-3">
                    <p className="text-xl font-bold text-slate-900">{v}</p>
                    <p className="text-[11px] text-slate-500">{k}</p>
                  </div>
                ))}
              </div>
              {!res.confirmado && res.vista_previa.length > 0 && (
                <div className="overflow-hidden rounded-xl ring-1 ring-slate-200">
                  <table className="min-w-full text-xs">
                    <thead className="bg-slate-50 text-left font-semibold text-slate-500">
                      <tr><th className="px-3 py-2">SKU</th><th className="px-3 py-2">Nombre</th><th className="px-3 py-2">Categoría</th><th className="px-3 py-2 text-right">Precio</th><th className="px-3 py-2">Acción</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {res.vista_previa.map((f) => (
                        <tr key={f.fila}>
                          <td className="px-3 py-2 font-mono text-slate-600">{f.sku}</td>
                          <td className="px-3 py-2 text-slate-900">{f.nombre}</td>
                          <td className="px-3 py-2 text-slate-600">{f.categoria || "—"}</td>
                          <td className="px-3 py-2 text-right text-slate-700">{f.precio_venta != null ? clp(f.precio_venta) : "—"}</td>
                          <td className="px-3 py-2"><Chip className={COLOR_ACCION[f.accion]}>{f.accion === "SIN_CAMBIOS" ? "Sin cambios" : f.accion === "NUEVO" ? "Nuevo" : "Actualiza"}</Chip></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {res.errores.length > 0 && (
                <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                  <p className="mb-1 font-semibold">Filas que no se importarán:</p>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {res.errores.slice(0, 8).map((e) => <li key={e.fila}>Fila {e.fila}: {e.error}</li>)}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
          <Boton variante="secundario" onClick={cerrar}>{res?.confirmado ? "Cerrar" : "Cancelar"}</Boton>
          {!res?.confirmado && (
            <Boton disabled={!archivo || !res || cargando || res.nuevos + res.actualizados === 0}
              onClick={() => archivo && procesar(archivo, true)}>
              <Upload className="h-4 w-4" /> {cargando ? "Procesando…" : `Importar ${res ? res.nuevos + res.actualizados : ""} productos`}
            </Boton>
          )}
        </div>
      </div>
    </div>
  );
};
