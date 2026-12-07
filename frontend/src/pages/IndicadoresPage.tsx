// Indicadores de gestión (KPI del informe) calculados con los datos propios del monitor
import { useState, type ReactNode } from "react";
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  BarChart3, CalendarRange, CheckCircle2, Clock, Database, FlaskConical, Hand, Megaphone,
  PackageX, ShieldCheck, Target, Timer, ArrowUpFromLine,
} from "lucide-react";
import { MainTemplate } from "../components/templates/MainTemplate";
import { Card, CardHeader, Vacio, cx, minutosTexto } from "../components/ui";
import { usePolling } from "../hooks/polling/usePolling";
import { indicadoresService, type Indicadores } from "../services/indicadores.service";

// Colores por tipo: mismos que los chips de estado
const SERIES = [
  { clave: "QUIEBRE", nombre: "Quiebre de exhibición", color: "#ef4444" },
  { clave: "MAL_UBICADO", nombre: "Fuera de planograma", color: "#8b5cf6" },
  { clave: "QUIEBRE_PARCIAL", nombre: "Facing insuficiente", color: "#f59e0b" },
  { clave: "DESORDEN", nombre: "Desorden", color: "#f97316" },
];
const pct = (v: number | null | undefined) => (v == null ? "—" : `${v}%`);

const PERIODOS = [
  { dias: 1, texto: "Hoy", detalle: "por hora" },
  { dias: 7, texto: "Últimos 7 días", detalle: "por día" },
  { dias: 30, texto: "Últimos 30 días", detalle: "por día" },
  { dias: 90, texto: "Últimos 90 días", detalle: "por semana" },
  { dias: 365, texto: "Último año", detalle: "por mes" },
];
const TITULO_ESCALA = { hora: "Alertas generadas por hora", dia: "Alertas generadas por día", semana: "Alertas generadas por semana", mes: "Alertas generadas por mes" };
const ORIGENES = [
  { valor: "todos", texto: "Todos los datos" },
  { valor: "reales", texto: "Solo reales" },
  { valor: "simulados", texto: "Solo simulados" },
];

const Selector = ({ icon: Icon, etiqueta, valor, onChange, opciones }: {
  icon: typeof CalendarRange; etiqueta: string; valor: string | number; onChange: (v: string) => void;
  opciones: { valor: string | number; texto: string }[];
}) => (
  <label className="flex items-center gap-2 rounded-lg bg-white py-1.5 pl-3 pr-1.5 text-sm shadow-sm ring-1 ring-inset ring-slate-300">
    <Icon className="h-4 w-4 text-slate-500" />
    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{etiqueta}</span>
    <select value={valor} onChange={(e) => onChange(e.target.value)}
      className="cursor-pointer rounded-md border-0 bg-transparent py-1 pl-1 pr-7 text-sm font-semibold text-slate-900 focus:ring-0">
      {opciones.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
    </select>
  </label>
);

// ---- Panel EN VIVO (oscuro): lo que pasa en la sala en este momento
const Vivo = ({ etiqueta, valor, detalle, barra, meta }: {
  etiqueta: string; valor: ReactNode; detalle?: string; barra?: number | null; meta?: number;
}) => (
  <div className="min-w-0 flex-1 px-5 py-4">
    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{etiqueta}</p>
    <p className="mt-1 text-3xl font-bold tracking-tight text-white">{valor}</p>
    {barra != null && (
      <div className="relative mt-2 h-1.5 rounded-full bg-slate-700">
        <div className={cx("h-1.5 rounded-full", meta && barra < meta ? "bg-amber-400" : "bg-emerald-400")} style={{ width: `${Math.min(barra, 100)}%` }} />
        {meta && <span className="absolute -top-1 h-3.5 w-0.5 bg-white/70" style={{ left: `${meta}%` }} title={`Meta ${meta}%`} />}
      </div>
    )}
    {detalle && <p className="mt-1.5 text-xs text-slate-400">{detalle}</p>}
  </div>
);

// ---- Tarjeta del PERIODO (clara) con estado respecto de la meta
const Meta = ({ etiqueta, valor, detalle, icon: Icon, cumple }: {
  etiqueta: string; valor: ReactNode; detalle: string; icon: typeof Clock; cumple?: boolean | null;
}) => (
  <Card className="p-5">
    <div className="flex items-start justify-between gap-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{etiqueta}</p>
      <div className="rounded-lg bg-slate-100 p-2 text-slate-600"><Icon className="h-4 w-4" /></div>
    </div>
    <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{valor}</p>
    <div className="mt-1 flex flex-wrap items-center gap-2">
      {cumple != null && (
        <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
          cumple ? "bg-marca-50 text-marca-800 ring-marca-200" : "bg-red-50 text-red-700 ring-red-200")}>
          {cumple ? "Cumple la meta" : "Bajo la meta"}
        </span>
      )}
      <p className="text-xs text-slate-500">{detalle}</p>
    </div>
  </Card>
);

const TituloSeccion = ({ icon: Icon, titulo, bajada, extra }: { icon: typeof Clock; titulo: string; bajada?: string; extra?: ReactNode }) => (
  <div className="mb-3 flex flex-wrap items-center gap-3">
    <div className="rounded-lg bg-slate-200/70 p-1.5 text-slate-700"><Icon className="h-4 w-4" /></div>
    <div>
      <p className="text-sm font-semibold text-slate-900">{titulo}</p>
      {bajada && <p className="text-xs text-slate-500">{bajada}</p>}
    </div>
    {extra}
  </div>
);

// ¿Los quiebres de exhibición eran falta de producto o producto hundido al fondo de la repisa?
const Frenteo = ({ q }: { q?: Indicadores["calidad"] }) => {
  if (!q || !q.quiebres_corregidos) return null;
  const fila = (texto: string, ayuda: string, v: number | null) => (
    <div className="py-2">
      <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
        <span className="text-slate-700">{texto} <span className="text-xs text-slate-400">· {ayuda}</span></span>
        <span className="font-semibold tabular-nums text-slate-900">{pct(v)}</span>
      </div>
      <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-teal-500" style={{ width: `${v ?? 0}%` }} /></div>
    </div>
  );
  return (
    <Card className="mt-4 p-5">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
            <ArrowUpFromLine className="h-4 w-4" /> Resueltos solo frenteando
          </div>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{pct(q.frenteo_pct)}</p>
          <p className="mt-1 text-xs text-slate-500">
            {q.frenteados} de {q.quiebres_corregidos} quiebres de exhibición corregidos por el personal: había producto al fondo de la repisa
            y bastó con traerlo al frente. Es un problema de frenteo, no de abastecimiento.
          </p>
        </div>
        <div className="lg:col-span-8">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Según lo que ve la cámara en el nivel</p>
          {fila("Niveles con visión solo frontal", "normalmente los bajos", q.frenteo_frontal_pct)}
          {fila("Niveles con visión completa", "normalmente el superior", q.frenteo_completa_pct)}
        </div>
      </div>
    </Card>
  );
};

const fechaLarga = (d: Date) => d.toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" });

export const IndicadoresPage = () => {
  const [dias, setDias] = useState(7);
  const [origen, setOrigen] = useState("todos");
  const { datos, actualizado } = usePolling(() => indicadoresService.get(dias, origen), 15000, [dias, origen]);
  const ea = datos?.estado_actual;
  const p = datos?.periodo;
  const q = datos?.calidad;
  const periodo = PERIODOS.find((x) => x.dias === dias);
  const rango = datos ? `${fechaLarga(new Date(datos.desde))} – ${fechaLarga(new Date())}` : "";
  const validas = (p?.alertas_generadas ?? 0) - (p?.alertas_descartadas ?? 0);

  return (
    <MainTemplate
      title="Indicadores"
      subtitle="Estado de la sala en vivo y desempeño del equipo en el periodo elegido"
      actions={
        <>
          <Selector icon={Database} etiqueta="Datos" valor={origen} onChange={setOrigen} opciones={ORIGENES} />
          <Selector icon={CalendarRange} etiqueta="Periodo" valor={dias} onChange={(v) => setDias(Number(v))}
            opciones={PERIODOS.map((x) => ({ valor: x.dias, texto: `${x.texto} (${x.detalle})` }))} />
        </>
      }
    >
      <div className="space-y-8">
        {!!datos?.alertas_simuladas && (
          <div className="flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              <strong>Incluye datos simulados para demostración:</strong> {datos.alertas_simuladas} de {datos.periodo.alertas_generadas} alertas
              del periodo se generaron con <code className="rounded bg-amber-100 px-1">simular_historial</code>. Usa «Datos» para verlos por separado.
            </p>
          </div>
        )}

        {/* ============ EN VIVO ============ */}
        <section className="overflow-hidden rounded-2xl shadow-lg"
          style={{ background: "linear-gradient(135deg, #0f172a 0%, #0f172a 55%, #052e2b 100%)", border: "1px solid rgba(52, 211, 153, 0.35)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </span>
              <p className="text-sm font-semibold text-white">Estado actual de la sala</p>
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">En vivo</span>
            </div>
            <p className="text-xs text-slate-400">No depende del periodo · actualizado {actualizado?.toLocaleTimeString("es-CL") ?? "—"}</p>
          </div>
          <div className="flex flex-wrap divide-white/10 lg:divide-x">
            <Vivo etiqueta="Disponibilidad (OSA)" valor={pct(ea?.osa_pct)} barra={ea?.osa_pct} meta={95}
              detalle={`${ea?.zonas_monitoreadas ?? 0} zonas con producto visible · meta 95%`} />
            <Vivo etiqueta="Cumplimiento de planograma" valor={pct(ea?.cumplimiento_planograma_pct)} barra={ea?.cumplimiento_planograma_pct} meta={90}
              detalle="Zonas en estado correcto · meta 90%" />
            <Vivo etiqueta="Alertas abiertas" valor={(ea?.alertas_pendientes ?? 0) + (ea?.alertas_en_reposicion ?? 0)}
              detalle={`${ea?.alertas_pendientes ?? 0} pendientes · ${ea?.alertas_en_reposicion ?? 0} en reposición`} />
            <Vivo etiqueta="Esperando stock" valor={ea?.esperando_stock ?? 0} detalle="Sin producto en bodega" />
            <Vivo etiqueta="Góndolas con señal" valor={ea ? `${ea.gondolas_activas - ea.gondolas_sin_senal}/${ea.gondolas_activas}` : "—"}
              detalle="Nodo de la sucursal enviando lecturas" />
          </div>
        </section>

        {/* ============ PERIODO ============ */}
        <section>
          <TituloSeccion icon={CalendarRange} titulo={`Desempeño del equipo · ${periodo?.texto ?? ""}`} bajada={rango} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Meta etiqueta="Tiempo medio de resolución" icon={Clock} valor={minutosTexto(p?.mttr_minutos)}
              cumple={p?.mttr_minutos != null ? p.mttr_minutos <= 15 : null} detalle="Detección → cierre · meta ≤ 15 min" />
            <Meta etiqueta="Tiempo de reacción" icon={Timer} valor={minutosTexto(p?.tiempo_reaccion_minutos)}
              detalle="Detección → alguien la toma" />
            <Meta etiqueta="Tasa de atención" icon={Hand} valor={pct(p?.tasa_atencion_pct)}
              cumple={p?.tasa_atencion_pct != null ? p.tasa_atencion_pct >= 90 : null}
              detalle={`${p?.alertas_atendidas ?? 0} de ${validas} válidas · meta ≥ 90%`} />
            <Meta etiqueta="Alertas del periodo" icon={BarChart3} valor={p?.alertas_generadas ?? 0}
              detalle={`${minutosTexto(p?.minutos_en_quiebre)} acumulados en quiebre de exhibición`} />
          </div>
        </section>

        <section>
          <TituloSeccion icon={Target} titulo="Calidad de la detección y abastecimiento"
            bajada="Según lo que registra el personal al atender: falsos positivos, problemas no detectados y faltas de stock" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Meta etiqueta="Precisión de las alertas" icon={ShieldCheck} valor={pct(q?.precision_pct)}
              cumple={q?.precision_pct != null ? q.precision_pct >= 90 : null}
              detalle={`${q?.falsos_positivos ?? 0} falsos positivos · tasa ≤ 10%`} />
            <Meta etiqueta="Cobertura de detección" icon={CheckCircle2} valor={pct(q?.cobertura_pct)}
              detalle={`${q?.falsos_negativos_reportados ?? 0} problemas reportados que el sistema no vio`} />
            <Meta etiqueta="Falsos negativos reportados" icon={Megaphone} valor={q?.falsos_negativos_reportados ?? 0}
              detalle="Registrados por el personal desde su celular" />
            <Meta etiqueta="Sin stock en bodega" icon={PackageX} valor={q?.sin_stock_bodega ?? 0}
              detalle="El reponedor no encontró producto en bodega para reponer" />
          </div>
          <Frenteo q={q} />
        </section>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <Card className="xl:col-span-8">
            <CardHeader icon={BarChart3} titulo={datos ? TITULO_ESCALA[datos.escala] : "Alertas generadas"} bajada={`${p?.alertas_generadas ?? 0} alertas en el periodo · ${minutosTexto(p?.minutos_en_quiebre)} acumulados en quiebre de exhibición`} />
            <div className="h-72 p-4">
              {datos && (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={datos.serie} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="etiqueta" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false}
                      interval={datos.escala === "hora" ? 2 : datos.serie.length > 15 ? 2 : 0} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: "#f1f5f9" }} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
                    {SERIES.map((s) => <Bar key={s.clave} dataKey={s.clave} name={s.nombre} stackId="a" fill={s.color} maxBarSize={36} isAnimationActive={false} />)}
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>

          <Card className="xl:col-span-4">
            <CardHeader titulo="Dónde se concentran" bajada="Góndolas y productos con más alertas" />
            <div className="space-y-5 p-5">
              {datos && !datos.top_gondolas.length && <Vacio icon={CheckCircle2} titulo="Sin alertas en el periodo" />}
              {!!datos?.top_gondolas.length && (
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Góndolas</p>
                  {datos.top_gondolas.map((g) => (
                    <Barra key={g.codigo} texto={`${g.codigo} · ${g.nombre}`} valor={g.cantidad} max={datos.top_gondolas[0].cantidad} />
                  ))}
                </div>
              )}
              {!!datos?.top_productos_quiebre.length && (
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Productos con más quiebres de exhibición</p>
                  {datos.top_productos_quiebre.map((x) => (
                    <Barra key={x.producto} texto={x.producto} valor={x.cantidad} max={datos.top_productos_quiebre[0].cantidad} rojo />
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </MainTemplate>
  );
};

const Barra = ({ texto, valor, max, rojo = false }: { texto: string; valor: number; max: number; rojo?: boolean }) => (
  <div className="py-1.5">
    <div className="flex justify-between gap-2 text-xs">
      <span className="truncate text-slate-700">{texto}</span>
      <span className="font-semibold text-slate-900">{valor}</span>
    </div>
    <div className="mt-1 h-1.5 rounded-full bg-slate-100">
      <div className={rojo ? "h-1.5 rounded-full bg-red-400" : "h-1.5 rounded-full bg-slate-500"} style={{ width: `${(100 * valor) / Math.max(max, 1)}%` }} />
    </div>
  </div>
);
