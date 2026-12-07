import api from "../api/axios";

export type EstadoZona = "OK" | "QUIEBRE" | "QUIEBRE_PARCIAL" | "DESORDEN" | "MAL_UBICADO";
export type NivelCriticidad = "CRITICA" | "ALTA" | "MEDIA" | "BAJA";

export interface GondolaMapa {
  id: number;
  codigo: string;
  nombre: string;
  x: number;
  y: number;
  ancho: number;
  alto: number;
  simulada: boolean;
  estado_peor: EstadoZona;
  alertas_activas: number;
  puntaje_max: number;
  nivel_max: NivelCriticidad | null;
  con_senal: boolean;
}

export interface PlanoMapa {
  plano: { id: number; nombre: string; ancho_m: number; alto_m: number } | null;
  gondolas: GondolaMapa[];
}

export interface AlertaPriorizada {
  id: number;
  gondola: number;
  gondola_codigo: string;
  gondola_nombre: string;
  nivel_slot: number;
  posicion_slot: number;
  visibilidad: "COMPLETA" | "FRONTAL";
  producto_nombre: string;
  marca: string | null;
  tipo: EstadoZona;
  estado: "PENDIENTE" | "EN_REPOSICION";
  accion_sugerida: "REPONER" | "SIN_EXISTENCIAS" | "ORDENAR";
  detectada_en: string;
  tomada_en: string | null;
  evidencia_en: string | null;
  sin_stock_en: string | null;
  origen: "SISTEMA" | "MANUAL";
  tomada_por: number | null;
  tomada_por_nombre: string | null;
  minutos_abierta: number;
  perdida_pesos: number;
  puntaje: number;
  nivel_criticidad: NivelCriticidad;
}

export interface UbicacionPayload {
  gondola: number;
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export const planoService = {
  getPlano: async (): Promise<PlanoMapa> => (await api.get("/plano/")).data,
  getAlertas: async (): Promise<AlertaPriorizada[]> => (await api.get("/alertas/priorizadas/")).data,
  guardarUbicaciones: async (items: UbicacionPayload[]) => (await api.put("/plano/ubicaciones/", items)).data,
};
