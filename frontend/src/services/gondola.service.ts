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

export const gondolaService = {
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
  resolverAlerta: async (id: number) => {
    const { data } = await api.post(`/alertas/${id}/resolver/`);
    return data;
  },
  descartarAlerta: async (id: number, motivo: string) => {
    const { data } = await api.post(`/alertas/${id}/descartar/`, { motivo });
    return data;
  },
  // URL del último frame que analizó el worker (con las cajas de YOLO).
  // `tick` fuerza al navegador a pedir una imagen nueva en cada refresco.
  getFrameUrl: (gondolaId: number, tick: number): string => {
    const base = (api.defaults.baseURL || "/api").replace(/\/$/, "");
    return `${base}/gondolas/${gondolaId}/frame_actual/?t=${tick}`;
  },
};