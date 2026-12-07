import api from "../api/axios";

export interface SlotEstadoVivo {
  id: number;
  nivel: number;
  posicion: number;
  producto_esperado: number;
  producto_nombre: string;
  producto_codigo: string;
  stock_actual: number;
  precio_venta: string;
  facing_esperado: number;
  minimo_visible: number;
  visibilidad: "COMPLETA" | "FRONTAL";
  // Zona del planograma en coordenadas normalizadas (0..1) sobre el frame
  roi_x_min: number;
  roi_y_min: number;
  roi_x_max: number;
  roi_y_max: number;
  estado_vivo?: {
    estado_actual: "OK" | "QUIEBRE" | "QUIEBRE_PARCIAL" | "DESORDEN" | "MAL_UBICADO";
    facing_detectado: number;
    actualizado_en: string;
  };
}

export interface GondolaMonitor {
  id: number;
  codigo: string;
  nombre: string;
  categoria_nombre: string;
  ubicacion: string;
  ultimo_latido: string | null;
  alertas_activas_count: number;
  slots: SlotEstadoVivo[];
  planograma: { version: number | null; publicado_en: string | null; tiene_borrador: boolean };
}

export interface AlertaVisualItem {
  id: number;
  gondola: number;
  gondola_codigo: string;
  gondola_nombre: string;
  nivel_slot: number;
  posicion_slot: number;
  producto_nombre: string;
  producto_codigo: string;
  tipo: "QUIEBRE" | "QUIEBRE_PARCIAL" | "DESORDEN" | "MAL_UBICADO";
  estado: "PENDIENTE" | "EN_REPOSICION" | "RESUELTA" | "DESCARTADA";
  accion_sugerida: "REPONER" | "SIN_EXISTENCIAS" | "ORDENAR";
  stock_actual_bodega: number;
  detectada_en: string;
  metrica_en_vivo: {
    duracion_segundos: number;
    tasa_venta_hora_aplicada: number;
    unidades_perdidas_estimadas: number;
    venta_perdida_pesos: string;
  } | null;
}

export interface ResumenImpacto {
  alertas_pendientes: number;
  alertas_en_reposicion: number;
  quiebres_con_stock_bodega: number;
  quiebres_sin_stock_tienda: number;
  perdida_en_curso_pesos: number;
  perdida_acumulada_hoy_pesos: number;
  unidades_perdidas_hoy: number;
  minutos_totales_quiebre_hoy: number;
}

export interface AlertaHistorial {
  id: number;
  gondola: number;
  gondola_codigo: string;
  gondola_nombre: string;
  nivel_slot: number;
  posicion_slot: number;
  producto_nombre: string;
  tipo: "QUIEBRE" | "QUIEBRE_PARCIAL" | "DESORDEN" | "MAL_UBICADO";
  estado: "RESUELTA" | "DESCARTADA";
  detectada_en: string;
  tomada_en: string | null;
  resuelta_en: string | null;
  duracion_minutos: number | null;
  tomada_por_nombre: string | null;
  resuelta_por_nombre: string | null;
  motivo_descarte: string;
  resultado: "" | "CORREGIDO" | "FRENTEADO" | "AUTO" | "FALSO_POSITIVO" | "FALSO_NEGATIVO" | "SIN_STOCK";
  origen: "SISTEMA" | "MANUAL";
}

export const gondolaService = {
  getHistorial: async (params: { dias: number; tipo?: string; estado?: string; gondola?: number }): Promise<AlertaHistorial[]> => {
    const { data } = await api.get("/alertas/historial/", { params });
    return data;
  },
  getGondolas: async (): Promise<GondolaMonitor[]> => {
    const { data } = await api.get("/gondolas/");
    return Array.isArray(data) ? data : data.results || [];
  },
  getAlertasActivas: async (gondolaId?: number): Promise<AlertaVisualItem[]> => {
    const params: Record<string, string | number> = { estado: "ACTIVAS" };
    if (gondolaId) params.gondola = gondolaId;
    const { data } = await api.get("/alertas/", { params });
    return Array.isArray(data) ? data : data.results || [];
  },
  getResumenImpacto: async (): Promise<ResumenImpacto> => {
    const { data } = await api.get("/alertas/resumen_impacto/");
    return data;
  },
  tomarAlerta: async (id: number) => {
    const { data } = await api.post(`/alertas/${id}/tomar/`);
    return data;
  },
  /** resultado "FRENTEADO": había producto atrás y bastó con traerlo al frente. */
  resolverAlerta: async (id: number, resultado: "CORREGIDO" | "FRENTEADO" = "CORREGIDO") => {
    const { data } = await api.post(`/alertas/${id}/resolver/`, { resultado });
    return data;
  },
  sinStock: async (id: number) => (await api.post(`/alertas/${id}/sin-stock/`)).data,
  reportarNoDetectado: async (p: { gondola: number; nivel: number; posicion: number; tipo: string; corregido: boolean }) =>
    (await api.post("/alertas/reportar/", p)).data,
  descartarAlerta: async (id: number, motivo: string) => {
    const { data } = await api.post(`/alertas/${id}/descartar/`, { motivo });
    return data;
  },
  // URL del último frame que analizó el worker (con las cajas de YOLO).
  // `tick` fuerza al navegador a pedir una imagen nueva en cada refresco.
  // Captura congelada que confirmó la alerta (no cambia con el video)
  getEvidenciaUrl: (alertaId: number): string => {
    const base = (api.defaults.baseURL || "/api").replace(/\/$/, "");
    return `${base}/alertas/${alertaId}/evidencia/`;
  },
  getFrameUrl: (gondolaId: number, tick: number): string => {
    const base = (api.defaults.baseURL || "/api").replace(/\/$/, "");
    return `${base}/gondolas/${gondolaId}/frame_actual/?t=${tick}`;
  },
};