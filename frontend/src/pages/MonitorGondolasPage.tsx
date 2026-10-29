// frontend/src/pages/MonitorGondolasPage.tsx
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MainTemplate } from "../components/templates/MainTemplate";
import {
  gondolaService,
  GondolaMonitor,
  AlertaVisualItem,
  ResumenImpacto,
} from "../services/gondola.service";
import {
  Video,
  Eye,
  EyeOff,
  Clock,
  PackageCheck,
  PackageX,
  TrendingDown,
  Activity,
  Radio,
  PencilRuler,
} from "lucide-react";

const ESTILO_SLOT_CLARO: Record<string, string> = {
  OK: "bg-emerald-50 border-emerald-500 text-emerald-900",
  QUIEBRE: "bg-red-50 border-red-500 text-red-900",
  QUIEBRE_PARCIAL: "bg-amber-50 border-amber-500 text-amber-900",
  DESORDEN: "bg-orange-50 border-orange-500 text-orange-900",
  MAL_UBICADO: "bg-purple-50 border-purple-500 text-purple-900",
};

const BADGE_ESTADO: Record<string, string> = {
  OK: "bg-emerald-600 text-white",
  QUIEBRE: "bg-red-600 text-white",
  QUIEBRE_PARCIAL: "bg-amber-500 text-white",
  DESORDEN: "bg-orange-500 text-white",
  MAL_UBICADO: "bg-purple-600 text-white",
};

// Video en vivo (MJPEG) que emite el propio worker. Si no está disponible, el monitor
// cae solo al frame por polling de siempre. Para otra dirección: VITE_STREAM_URL en frontend/.env
const STREAM_URL: string = import.meta.env.VITE_STREAM_URL ?? "http://localhost:8765/stream";

// Colores de las zonas (ROI) dibujadas sobre el frame
const COLOR_ROI: Record<string, string> = {
  OK: "border-emerald-400 bg-emerald-400/10",
  QUIEBRE: "border-red-500 bg-red-500/25",
  QUIEBRE_PARCIAL: "border-amber-400 bg-amber-400/20",
  DESORDEN: "border-orange-400 bg-orange-400/20",
  MAL_UBICADO: "border-purple-400 bg-purple-400/25",
};

const SEGUNDOS_SIN_SENAL = 10;

export const MonitorGondolasPage: React.FC = () => {
  const [gondolas, setGondolas] = useState<GondolaMonitor[]>([]);
  const [gondolaSeleccionada, setGondolaSeleccionada] = useState<number | null>(null);
  const [alertas, setAlertas] = useState<AlertaVisualItem[]>([]);
  const [resumen, setResumen] = useState<ResumenImpacto | null>(null);

  // Frame real que analizó el worker YOLO
  const [frameTick, setFrameTick] = useState<number>(() => Date.now());
  const [frameError, setFrameError] = useState<boolean>(false);
  const [usarStream, setUsarStream] = useState<boolean>(true);
  const [mostrarROI, setMostrarROI] = useState<boolean>(true);

  const cargarDatos = async () => {
    try {
      const [listaGondolas, kpis, listaAlertas] = await Promise.all([
        gondolaService.getGondolas(),
        gondolaService.getResumenImpacto(),
        gondolaService.getAlertasActivas(gondolaSeleccionada || undefined),
      ]);
      setGondolas(listaGondolas);
      setResumen(kpis);
      setAlertas(listaAlertas);
      if (!gondolaSeleccionada && listaGondolas.length > 0) {
        setGondolaSeleccionada(listaGondolas[0].id);
      }
    } catch (err) {
      console.error("Error cargando monitor de góndolas:", err);
    }
  };

  useEffect(() => {
    cargarDatos();
    const timer = setInterval(cargarDatos, 3000);
    return () => clearInterval(timer);
  }, [gondolaSeleccionada]);

  // Si el stream no responde, se usa el frame por polling y se reintenta el stream cada 5 s
  useEffect(() => {
    if (usarStream) return;
    const t = setTimeout(() => setUsarStream(true), 5000);
    return () => clearTimeout(t);
  }, [usarStream]);

  // Refresca el frame una vez por segundo (solo se usa cuando no hay stream)
  useEffect(() => {
    const timer = setInterval(() => setFrameTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const gondolaActiva = gondolas.find((g) => g.id === gondolaSeleccionada);

  const segundosSinSenal = gondolaActiva?.ultimo_latido
    ? (Date.now() - new Date(gondolaActiva.ultimo_latido).getTime()) / 1000
    : null;
  const conSenal = segundosSinSenal !== null && segundosSinSenal < SEGUNDOS_SIN_SENAL;

  const formatearCLP = (valor: number | string) =>
    new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP" }).format(
      Number(valor)
    );

  const formatearDuracion = (segundos: number) => {
    const min = Math.floor(segundos / 60);
    const seg = segundos % 60;
    return `${min}m ${seg}s`;
  };

  return (
    <MainTemplate title="Monitor Inteligente de Góndolas y Planogramas">
      <div className="space-y-6 w-full">
        {/* 1. Barra Superior de Selección de Góndola */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-lg border border-blue-200 shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                Auditoría Visual YOLO · Cruce con Inventario y Costo de Oportunidad
              </h2>
              <p className="text-xs text-slate-500">
                Último pulso recibido:{" "}
                <strong className="text-slate-700">
                  {gondolaActiva?.ultimo_latido
                    ? new Date(gondolaActiva.ultimo_latido).toLocaleTimeString()
                    : "Sin señal activa"}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {gondolas.map((g) => (
              <button
                key={g.id}
                onClick={() => setGondolaSeleccionada(g.id)}
                className={`px-4 py-2 rounded-lg border text-sm font-semibold transition cursor-pointer ${
                  gondolaSeleccionada === g.id
                    ? "bg-blue-600 border-blue-600 text-white shadow-sm"
                    : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
              >
                {g.codigo} · {g.nombre}
                {g.alertas_activas_count > 0 && (
                  <span className="ml-2 px-2 py-0.5 text-xs bg-red-600 text-white rounded-full font-bold">
                    {g.alertas_activas_count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* 2. KPIs en 4 Columnas */}
        {resumen && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex items-start justify-between">
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase">
                  Venta Perdida en Curso
                </span>
                <p className="text-2xl font-bold text-red-600 mt-1">
                  {formatearCLP(resumen.perdida_en_curso_pesos)}
                </p>
                <span className="text-xs text-slate-500">
                  Acumulado hoy: {formatearCLP(resumen.perdida_acumulada_hoy_pesos)}
                </span>
              </div>
              <div className="p-2.5 bg-red-50 text-red-600 rounded-lg shrink-0">
                <TrendingDown className="w-5 h-5" />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex items-start justify-between">
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase">
                  Tiempo en Quiebre (Hoy)
                </span>
                <p className="text-2xl font-bold text-amber-600 mt-1">
                  {resumen.minutos_totales_quiebre_hoy} min
                </p>
                <span className="text-xs text-slate-500">
                  ~{resumen.unidades_perdidas_hoy} unidades no vendidas
                </span>
              </div>
              <div className="p-2.5 bg-amber-50 text-amber-600 rounded-lg shrink-0">
                <Clock className="w-5 h-5" />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex items-start justify-between">
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase">
                  Para Reponer Ahora
                </span>
                <p className="text-2xl font-bold text-emerald-600 mt-1">
                  {resumen.quiebres_con_stock_bodega} alertas
                </p>
                <span className="text-xs text-slate-500">Con existencias en tienda</span>
              </div>
              <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-lg shrink-0">
                <PackageCheck className="w-5 h-5" />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex items-start justify-between">
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase">
                  Quiebre Total Tienda
                </span>
                <p className="text-2xl font-bold text-rose-600 mt-1">
                  {resumen.quiebres_sin_stock_tienda} alertas
                </p>
                <span className="text-xs text-slate-500">
                  Stock en inventario = 0 (Avisar a Compras)
                </span>
              </div>
              <div className="p-2.5 bg-rose-50 text-rose-600 rounded-lg shrink-0">
                <PackageX className="w-5 h-5" />
              </div>
            </div>
          </div>
        )}

        {/* 3. SECCIÓN CENTRAL: FRAME ANALIZADO POR YOLO (Izquierda) + PLANOGRAMA DIGITAL (Derecha) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Columna Izquierda (7 cols): el frame que YOLO acaba de analizar */}
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <Video className="w-5 h-5 text-blue-600" />
                <div>
                  <h3 className="text-base font-bold text-slate-800">
                    Cámara de Góndola · {gondolaActiva?.codigo}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Frames analizados por YOLO (con sus cajas), enviados por el worker
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    conSenal
                      ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                      : "bg-rose-100 text-rose-800 border-rose-300"
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  {conSenal ? "Worker en línea" : "SIN SEÑAL"}
                </span>

                {gondolaActiva && (
                  <Link
                    to={`/gondolas/${gondolaActiva.id}/planograma`}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
                    title="Cambiar el tamaño, la posición y el producto de cada zona del planograma"
                  >
                    <PencilRuler className="w-3.5 h-3.5" />
                    Modificar planograma
                  </Link>
                )}

                <button
                  onClick={() => setMostrarROI(!mostrarROI)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-semibold transition cursor-pointer"
                  title="Mostrar u ocultar las zonas (ROI) del planograma sobre el frame"
                >
                  {mostrarROI ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                  {mostrarROI ? "Ocultar zonas" : "Ver zonas"}
                </button>
              </div>
            </div>

            <div className="relative flex items-center justify-center w-full min-h-[320px] bg-slate-950 rounded-xl overflow-hidden border border-slate-800">
              {gondolaActiva && (
                // El contenedor se ajusta al tamaño de la imagen para que las zonas
                // queden exactamente sobre el frame (coordenadas normalizadas 0..1).
                <div className="relative w-fit max-w-full">
                  <img
                    src={usarStream ? STREAM_URL : gondolaService.getFrameUrl(gondolaActiva.id, frameTick)}
                    alt="Video en vivo de la góndola"
                    onLoad={() => setFrameError(false)}
                    onError={() => {
                      setFrameError(true);
                      setUsarStream(false);
                    }}
                    className={`block max-h-[70vh] w-auto max-w-full ${
                      frameError ? "hidden" : ""
                    }`}
                  />

                  {mostrarROI && !frameError && (
                    <div className="absolute inset-0 pointer-events-none">
                      {gondolaActiva.slots.map((slot) => {
                        const estado = slot.estado_vivo?.estado_actual || "OK";
                        return (
                          <div
                            key={slot.id}
                            className={`absolute border-2 border-dashed rounded ${
                              COLOR_ROI[estado] ?? COLOR_ROI.OK
                            }`}
                            style={{
                              left: `${slot.roi_x_min * 100}%`,
                              top: `${slot.roi_y_min * 100}%`,
                              width: `${(slot.roi_x_max - slot.roi_x_min) * 100}%`,
                              height: `${(slot.roi_y_max - slot.roi_y_min) * 100}%`,
                            }}
                          >
                            <span className="absolute top-0 left-0 text-[10px] font-bold bg-black/75 text-white px-1.5 py-0.5 rounded-br">
                              N{slot.nivel}-P{slot.posicion} · {slot.producto_nombre} ·{" "}
                              {slot.estado_vivo?.facing_detectado ?? 0}/{slot.facing_esperado}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {(frameError || !gondolaActiva) && (
                <div className="text-center p-8 space-y-3 max-w-md">
                  <p className="text-amber-400 font-bold text-sm">
                    Todavía no llegan frames del worker
                  </p>
                  <p className="text-slate-400 text-xs leading-relaxed">
                    Inicia el worker para que analice un video y envíe lo que ve:
                  </p>
                  <code className="block text-[11px] text-blue-300 bg-slate-900 rounded p-2 text-left">
                    python scripts/yolo_worker.py --source tu_video.MOV
                  </code>
                </div>
              )}
            </div>

            <p className="text-xs text-slate-500">
              Cada imagen es el frame que el modelo acaba de analizar. Las zonas punteadas son los
              ROI del planograma vigente: una detección cuenta para el slot cuya zona contiene el
              centro de su caja.
            </p>
          </div>

          {/* Columna Derecha (5 cols): Mapa Visual del Planograma por Niveles */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-800">
                Estado del Planograma: {gondolaActiva?.codigo}
              </h2>
              <span className="text-xs font-medium text-slate-500">
                3 Niveles · {gondolaActiva?.slots.length || 0} Posiciones
              </span>
            </div>

            <div className="space-y-4">
              {[1, 2, 3].map((nivel) => {
                const slotsNivel =
                  gondolaActiva?.slots.filter((s) => s.nivel === nivel) || [];
                return (
                  <div key={nivel} className="space-y-1.5">
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Bandeja / Nivel {nivel}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                      {slotsNivel.map((slot) => {
                        const estado = slot.estado_vivo?.estado_actual || "OK";
                        return (
                          <div
                            key={slot.id}
                            className={`p-3 rounded-lg border-2 transition ${ESTILO_SLOT_CLARO[estado]}`}
                          >
                            <div className="flex justify-between items-center gap-1">
                              <span
                                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${BADGE_ESTADO[estado]}`}
                              >
                                {estado}
                              </span>
                              <span className="text-xs font-bold">
                                Facing: {slot.estado_vivo?.facing_detectado ?? 0}/
                                {slot.facing_esperado}
                              </span>
                            </div>
                            <p className="font-bold text-sm mt-2 truncate" title={slot.producto_nombre}>
                              {slot.producto_nombre}
                            </p>
                            <div className="flex justify-between text-xs mt-1.5 font-medium opacity-80">
                              <span>Stock tienda: {slot.stock_actual} uds</span>
                              <span>{formatearCLP(slot.precio_venta)}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 4. SECCIÓN INFERIOR: Lista Completa de Alertas Activas */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-4">
          <div className="flex justify-between items-center border-b border-slate-100 pb-3">
            <h2 className="text-lg font-bold text-slate-800">
              Alertas Activas en Góndola ({alertas.length})
            </h2>
          </div>

          {alertas.length === 0 ? (
            <div className="p-8 text-center text-slate-500 border border-dashed border-slate-300 rounded-xl bg-slate-50">
              Planograma cumplido al 100%. No hay quiebres ni desórdenes activos.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {alertas.map((alerta) => (
                <div
                  key={alerta.id}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3"
                >
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded mr-2 ${
                          BADGE_ESTADO[alerta.tipo] || "bg-red-600 text-white"
                        }`}
                      >
                        {alerta.tipo}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">
                        {alerta.gondola_codigo} · Nivel {alerta.nivel_slot} · Posición{" "}
                        {alerta.posicion_slot}
                      </span>
                      <h3 className="font-bold text-base mt-1 text-slate-800">
                        {alerta.producto_nombre}
                      </h3>
                    </div>

                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded-full shrink-0 ${
                        alerta.accion_sugerida === "REPONER"
                          ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                          : alerta.accion_sugerida === "SIN_EXISTENCIAS"
                          ? "bg-rose-100 text-rose-800 border border-rose-300"
                          : "bg-amber-100 text-amber-800 border border-amber-300"
                      }`}
                    >
                      {alerta.accion_sugerida === "REPONER"
                        ? `Reponer (${alerta.stock_actual_bodega} en tienda)`
                        : alerta.accion_sugerida === "SIN_EXISTENCIAS"
                        ? "Sin existencias (0 uds)"
                        : "Ordenar Facing"}
                    </span>
                  </div>

                  {alerta.metrica_en_vivo && (
                    <div className="grid grid-cols-3 gap-2 p-3 rounded-lg bg-white border border-slate-200 text-xs">
                      <div>
                        <span className="text-slate-500 block">Tiempo en Quiebre</span>
                        <strong className="text-amber-600 text-sm">
                          {formatearDuracion(alerta.metrica_en_vivo.duracion_segundos)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Unidades Perdidas</span>
                        <strong className="text-slate-800 text-sm">
                          {alerta.metrica_en_vivo.unidades_perdidas_estimadas} uds
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Pérdida Estimada</span>
                        <strong className="text-red-600 text-sm">
                          {formatearCLP(alerta.metrica_en_vivo.venta_perdida_pesos)}
                        </strong>
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2 justify-end pt-1">
                    {alerta.estado === "PENDIENTE" && (
                      <button
                        onClick={() =>
                          gondolaService.tomarAlerta(alerta.id).then(cargarDatos)
                        }
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer transition"
                      >
                        Tomar Reposición
                      </button>
                    )}
                    <button
                      onClick={() =>
                        gondolaService.resolverAlerta(alerta.id).then(cargarDatos)
                      }
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer transition"
                    >
                      Marcar Resuelta
                    </button>
                    <button
                      onClick={() =>
                        gondolaService
                          .descartarAlerta(alerta.id, "Descartada por supervisor")
                          .then(cargarDatos)
                      }
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 cursor-pointer transition"
                    >
                      Descartar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </MainTemplate>
  );
};