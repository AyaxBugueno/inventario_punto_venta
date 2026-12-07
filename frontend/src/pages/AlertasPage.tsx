// Alertas: abiertas (priorizadas, con su ciclo de vida) e historial con trazabilidad
import { useState } from "react";
import { Link } from "react-router-dom";
import { BellRing, Camera, CheckCircle2, History, Inbox } from "lucide-react";
import { MainTemplate } from "../components/templates/MainTemplate";
import {
  Boton, Card, Chip, CriticidadChip, EstadoChip, Segmentado, Vacio, minutosTexto,
  TEXTO_ACCION, TEXTO_ESTADO, type EstadoZona, type TipoAlerta,
} from "../components/ui";
import { AccionesAlerta } from "../components/organisms/Monitor/AccionesAlerta";
import { EvidenciaModal } from "../components/organisms/Monitor/EvidenciaModal";
import { usePolling } from "../hooks/polling/usePolling";
import { planoService, type AlertaPriorizada } from "../services/plano.service";
import { gondolaService } from "../services/gondola.service";

type Vista = "abiertas" | "historial";

const RESULTADO: Record<string, [string, string]> = {
  CORREGIDO: ["Repuesta / corregida", "bg-marca-50 text-marca-800 ring-marca-200"],
  FRENTEADO: ["Traída al frente", "bg-teal-50 text-teal-800 ring-teal-200"],
  AUTO: ["Cerrada sola", "bg-slate-100 text-slate-600 ring-slate-200"],
  FALSO_POSITIVO: ["Falso positivo", "bg-violet-50 text-violet-800 ring-violet-200"],
  FALSO_NEGATIVO: ["Falso negativo", "bg-sky-50 text-sky-800 ring-sky-200"],
  SIN_STOCK: ["Sin stock en bodega", "bg-amber-50 text-amber-900 ring-amber-300"],
};
const ResultadoChip = ({ resultado, estado }: { resultado: string; estado: string }) => {
  const [t, c] = RESULTADO[resultado] ?? (estado === "DESCARTADA" ? ["Descartada", "bg-slate-100 text-slate-600 ring-slate-200"] : ["Resuelta", "bg-marca-50 text-marca-800 ring-marca-200"]);
  return <Chip className={c}>{t}</Chip>;
};
const TIPOS: TipoAlerta[] = ["QUIEBRE", "QUIEBRE_PARCIAL", "MAL_UBICADO", "DESORDEN"];

const fechaHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";

const FiltroTipo = ({ valor, onChange }: { valor: string; onChange: (v: string) => void }) => (
  <select value={valor} onChange={(e) => onChange(e.target.value)}
    className="rounded-lg border-0 bg-white py-2 pl-3 pr-8 text-sm text-slate-700 ring-1 ring-inset ring-slate-300">
    <option value="">Todos los tipos</option>
    {TIPOS.map((t) => <option key={t} value={t}>{TEXTO_ESTADO[t]}</option>)}
  </select>
);

const Abiertas = () => {
  const [tipo, setTipo] = useState("");
  const [estado, setEstado] = useState<"" | "PENDIENTE" | "EN_REPOSICION" | "SIN_STOCK">("");
  const { datos, refrescar } = usePolling(() => planoService.getAlertas(), 3000);
  const { datos: gondolas } = usePolling(() => gondolaService.getGondolas(), 15000);
  const [viendo, setViendo] = useState<AlertaPriorizada | null>(null);
  const slotDe = (a: AlertaPriorizada | null) =>
    a ? gondolas?.find((g) => g.id === a.gondola)?.slots.find((z) => z.nivel === a.nivel_slot && z.posicion === a.posicion_slot) : undefined;
  const filas = (datos ?? []).filter((a) => (!tipo || a.tipo === tipo) && (
    !estado || (estado === "SIN_STOCK" ? !!a.sin_stock_en : a.estado === estado && !a.sin_stock_en)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <FiltroTipo valor={tipo} onChange={setTipo} />
        <Segmentado valor={estado} onChange={setEstado} opciones={[
          { valor: "", texto: `Todas (${datos?.length ?? 0})` },
          { valor: "PENDIENTE", texto: "Pendientes" },
          { valor: "EN_REPOSICION", texto: "En reposición" },
          { valor: "SIN_STOCK", texto: `Sin stock en bodega (${(datos ?? []).filter((a) => a.sin_stock_en).length})` },
        ]} />
      </div>
      <Card>
        {datos && filas.length === 0 ? (
          <Vacio icon={CheckCircle2} titulo="No hay alertas abiertas" texto="Cuando una zona cambie de estado durante varias lecturas seguidas, aparecerá aquí." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {filas.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
                <div className="flex w-24 shrink-0 flex-col items-start gap-1">
                  <CriticidadChip nivel={a.nivel_criticidad} />
                  <span className="text-[11px] text-slate-500">puntaje {Math.round(a.puntaje)}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">{TEXTO_ACCION[a.tipo as TipoAlerta]} · {a.producto_nombre}</p>
                    <EstadoChip estado={a.tipo as EstadoZona} />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <Link to={`/gondolas/${a.gondola}`} className="font-semibold text-slate-700 underline-offset-2 hover:underline">{a.gondola_codigo}</Link>
                    {" "}· Nivel {a.nivel_slot} · Posición {a.posicion_slot} · abierta hace {minutosTexto(a.minutos_abierta)}
                  </p>
                </div>
                <div className="w-40 text-xs">
                  {a.sin_stock_en
                    ? <Chip className="bg-amber-50 text-amber-900 ring-amber-300">Sin stock en bodega · avisar a compras</Chip>
                    : a.estado === "EN_REPOSICION"
                    ? <Chip className="bg-sky-50 text-sky-800 ring-sky-200">En reposición{a.tomada_por_nombre ? ` · ${a.tomada_por_nombre}` : ""}</Chip>
                    : <Chip className="bg-slate-100 text-slate-700 ring-slate-200">Pendiente</Chip>}
                </div>
                <div className="flex gap-2">
                  <Boton variante="secundario" onClick={() => setViendo(a)}><Camera className="h-4 w-4" /> Ver captura</Boton>
                  <AccionesAlerta id={a.id} estado={a.estado} onCambio={refrescar} modo="supervision" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <EvidenciaModal alerta={viendo} slot={slotDe(viendo)} onClose={() => setViendo(null)} />
    </div>
  );
};

const Historial = () => {
  const [dias, setDias] = useState(7);
  const [tipo, setTipo] = useState("");
  const [estado, setEstado] = useState("");
  const { datos } = usePolling(() => gondolaService.getHistorial({ dias, tipo: tipo || undefined, estado: estado || undefined }), 15000, [dias, tipo, estado]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmentado valor={dias} onChange={setDias} opciones={[
          { valor: 1, texto: "Hoy" }, { valor: 7, texto: "7 días" }, { valor: 30, texto: "30 días" },
        ]} />
        <FiltroTipo valor={tipo} onChange={setTipo} />
        <Segmentado valor={estado} onChange={setEstado} opciones={[
          { valor: "", texto: "Todas" }, { valor: "RESUELTA", texto: "Resueltas" }, { valor: "DESCARTADA", texto: "Descartadas" },
        ]} />
      </div>
      <Card className="overflow-hidden">
        {datos && datos.length === 0 ? (
          <Vacio icon={Inbox} titulo="Sin alertas cerradas en el periodo" />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Detectada</th>
                  <th className="px-3 py-3">Ubicación</th>
                  <th className="px-3 py-3">Producto</th>
                  <th className="px-3 py-3">Tipo</th>
                  <th className="px-3 py-3">Resultado</th>
                  <th className="px-3 py-3 text-right">Duración</th>
                  <th className="px-5 py-3">Atendida por</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(datos ?? []).map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-5 py-3 text-slate-600">{fechaHora(a.detectada_en)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-slate-600">{a.gondola_codigo} · N{a.nivel_slot}-P{a.posicion_slot}</td>
                    <td className="px-3 py-3 font-medium text-slate-900">{a.producto_nombre}</td>
                    <td className="px-3 py-3"><EstadoChip estado={a.tipo as EstadoZona} /></td>
                    <td className="px-3 py-3">
                      <ResultadoChip resultado={a.resultado} estado={a.estado} />
                      {a.origen === "MANUAL" && <p className="mt-1 text-[11px] text-slate-500">Reportada por una persona</p>}
                      {a.motivo_descarte && <p className="mt-1 text-[11px] text-slate-500">{a.motivo_descarte}</p>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right text-slate-700">{minutosTexto(a.duracion_minutos)}</td>
                    <td className="px-5 py-3 text-slate-600">{a.resuelta_por_nombre || a.tomada_por_nombre || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};

export const AlertasPage = () => {
  const [vista, setVista] = useState<Vista>("abiertas");
  return (
    <MainTemplate
      title="Alertas"
      subtitle="Ciclo de vida completo: detección, toma, resolución o descarte"
      actions={
        <Segmentado valor={vista} onChange={setVista} opciones={[
          { valor: "abiertas", texto: "Abiertas" }, { valor: "historial", texto: "Historial" },
        ]} />
      }
    >
      <div className="mb-4 flex items-center gap-2 text-xs text-slate-500">
        {vista === "abiertas" ? <BellRing className="h-4 w-4" /> : <History className="h-4 w-4" />}
        {vista === "abiertas"
          ? "Ordenadas por criticidad. Las toma y resuelve el personal de reposición desde su celular; se cierran solas cuando la góndola vuelve a estar correcta. Aquí puedes revisar la captura y descartar falsas alarmas."
          : "Registro de cada alerta cerrada, con quién la atendió y cuánto tardó."}
      </div>
      {vista === "abiertas" ? <Abiertas /> : <Historial />}
    </MainTemplate>
  );
};
