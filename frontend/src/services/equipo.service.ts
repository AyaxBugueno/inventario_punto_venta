import api from "../api/axios";

export interface MarcaItem { id: number; nombre: string; proveedor?: string; productos?: number }
export interface MiembroEquipo {
  id: number;
  username: string;
  nombre: string;
  /** INTERNO: trabaja por góndolas (zona). EXTERNO: mercaderista que trabaja por marcas. */
  tipo: "INTERNO" | "EXTERNO";
  empresa: string;
  gondolas: { id: number; codigo: string; nombre: string }[];
  marcas: { id: number; nombre: string }[];
  alertas_abiertas: number;
  todas?: boolean;
}

export const equipoService = {
  listar: async (): Promise<MiembroEquipo[]> => (await api.get("/equipo/")).data,
  guardar: async (id: number, d: { tipo: string; empresa: string; gondolas: number[]; marcas: number[] }): Promise<MiembroEquipo> =>
    (await api.put(`/equipo/${id}/`, d)).data,
  yo: async (): Promise<MiembroEquipo & { todas: boolean }> => (await api.get("/equipo/yo/")).data,
  marcas: async (): Promise<MarcaItem[]> => (await api.get("/marcas/")).data,
};
