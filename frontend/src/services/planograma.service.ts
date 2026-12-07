import api from "../api/axios";

/** Qué alcanza a ver la cámara en la zona: toda la profundidad o solo el frente. */
export type Visibilidad = "COMPLETA" | "FRONTAL";

export interface SlotEditor {
  id: number;
  nivel: number;
  posicion: number;
  producto_esperado: number;
  producto_nombre: string;
  producto_codigo: string;
  stock_actual: number;
  facing_esperado: number;
  minimo_visible: number;
  visibilidad: Visibilidad;
  roi_x_min: number;
  roi_y_min: number;
  roi_x_max: number;
  roi_y_max: number;
}

export interface PlanogramaEditor {
  id: number;
  version: number;
  estado: "BORRADOR" | "VIGENTE" | "ARCHIVADO";
  umbral_apertura_snapshots: number;
  umbral_cierre_snapshots: number;
  publicado_en: string;
  slots: SlotEditor[];
}

export interface EstadoEditor {
  gondola: { id: number; codigo: string; nombre: string };
  vigente: PlanogramaEditor | null;
  borrador: PlanogramaEditor | null;
}

export interface PublicacionResultado extends EstadoEditor {
  version_publicada: number;
  alertas_cerradas: number;
}

/** Lo que el backend espera por cada zona (nivel/posición los calcula él). */
export interface SlotPayload {
  producto_esperado: number;
  facing_esperado: number;
  minimo_visible: number;
  visibilidad: Visibilidad;
  roi_x_min: number;
  roi_y_min: number;
  roi_x_max: number;
  roi_y_max: number;
}

export interface BorradorPayload {
  umbral_apertura_snapshots: number;
  umbral_cierre_snapshots: number;
  slots: SlotPayload[];
}

export interface FrameReferencia {
  /** URL local (blob:) lista para <img>. Hay que liberarla con URL.revokeObjectURL. */
  url: string;
  ancho: number;
  alto: number;
}

const base = (gondolaId: number) => `/gondolas/${gondolaId}`;

export const planogramaService = {
  /** Abre el borrador (copia del vigente) o devuelve el que ya existía. */
  abrirBorrador: async (gondolaId: number): Promise<EstadoEditor> => {
    const { data } = await api.post(`${base(gondolaId)}/planograma-editor/`);
    return data;
  },

  guardarBorrador: async (gondolaId: number, payload: BorradorPayload): Promise<EstadoEditor> => {
    const { data } = await api.put(`${base(gondolaId)}/planograma-editor/`, payload);
    return data;
  },

  descartarBorrador: async (gondolaId: number): Promise<void> => {
    await api.delete(`${base(gondolaId)}/planograma-editor/`);
  },

  publicar: async (gondolaId: number): Promise<PublicacionResultado> => {
    const { data } = await api.post(`${base(gondolaId)}/publicar-planograma/`);
    return data;
  },

  /**
   * Último frame que analizó el worker, como imagen local. Se pide por axios (y no con
   * <img src>) para que viaje la sesión y para poder leer sus dimensiones reales.
   * Devuelve null si todavía no llegó ninguno.
   */
  obtenerFrame: async (gondolaId: number): Promise<FrameReferencia | null> => {
    try {
      const { data } = await api.get<Blob>(`${base(gondolaId)}/frame_actual/`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(data);
      const dims = await new Promise<{ ancho: number; alto: number }>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ ancho: img.naturalWidth, alto: img.naturalHeight });
        img.onerror = () => reject(new Error("Imagen inválida"));
        img.src = url;
      }).catch(() => null);
      if (!dims) {
        URL.revokeObjectURL(url);
        return null;
      }
      return { url, ...dims };
    } catch {
      return null; // 404: aún no hay frames
    }
  },
};

/** Convierte un error de axios/DRF en un texto legible para el usuario. */
export function mensajeError(err: unknown): string {
  const data = (err as { response?: { data?: unknown } })?.response?.data;
  const textos: string[] = [];
  const recolectar = (v: unknown) => {
    if (typeof v === "string") textos.push(v);
    else if (Array.isArray(v)) v.forEach(recolectar);
    else if (v && typeof v === "object") Object.values(v).forEach(recolectar);
  };
  recolectar(data);
  const unicos = [...new Set(textos)];
  if (unicos.length) return unicos.slice(0, 3).join(" · ");
  return "No se pudo completar la operación. Revisa la conexión con el servidor.";
}
