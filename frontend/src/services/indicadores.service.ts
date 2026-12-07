import api from "../api/axios";

export interface Indicadores {
  periodo_dias: number;
  escala: "hora" | "dia" | "semana" | "mes";
  alertas_simuladas: number;
  desde: string;
  estado_actual: {
    zonas_monitoreadas: number;
    osa_pct: number | null;
    cumplimiento_planograma_pct: number | null;
    zonas_por_estado: Record<string, number>;
    alertas_pendientes: number;
    alertas_en_reposicion: number;
    esperando_stock: number;
    gondolas_activas: number;
    gondolas_sin_senal: number;
  };
  periodo: {
    alertas_generadas: number;
    alertas_resueltas: number;
    alertas_atendidas: number;
    alertas_descartadas: number;
    alertas_abiertas: number;
    tasa_atencion_pct: number | null;
    tasa_descarte_pct: number | null;
    mttr_minutos: number | null;
    tiempo_reaccion_minutos: number | null;
    minutos_en_quiebre: number;
  };
  calidad: {
    falsos_positivos: number;
    falsos_negativos_reportados: number;
    precision_pct: number | null;
    cobertura_pct: number | null;
    sin_stock_bodega: number;
    frenteados: number;
    quiebres_corregidos: number;
    frenteo_pct: number | null;
    frenteo_frontal_pct: number | null;
    frenteo_completa_pct: number | null;
  };
  serie: Array<{ etiqueta: string; total: number; QUIEBRE: number; QUIEBRE_PARCIAL: number; DESORDEN: number; MAL_UBICADO: number }>;
  por_tipo: Array<{ tipo: string; etiqueta: string; cantidad: number }>;
  top_gondolas: Array<{ codigo: string; nombre: string; cantidad: number }>;
  top_productos_quiebre: Array<{ producto: string; cantidad: number }>;
}

export interface ResultadoImportacion {
  nuevos: number;
  actualizados: number;
  sin_cambios: number;
  errores: Array<{ fila: number; error: string }>;
  total_errores: number;
  vista_previa: Array<{ fila: number; sku: string; nombre: string; categoria: string; precio_venta: number | null; accion: string }>;
  confirmado: boolean;
}

export const indicadoresService = {
  get: async (dias: number, origen = "todos"): Promise<Indicadores> =>
    (await api.get("/indicadores/", { params: { dias, origen } })).data,
  importarCatalogo: async (archivo: File, confirmar: boolean): Promise<ResultadoImportacion> => {
    const fd = new FormData();
    fd.append("archivo", archivo);
    fd.append("confirmar", String(confirmar));
    return (await api.post("/productos/importar/", fd, { headers: { "Content-Type": "multipart/form-data" } })).data;
  },
};
