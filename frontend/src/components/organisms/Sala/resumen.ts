// Resumen en vivo de una góndola, compartido por la vista Mapa y la vista Lista del módulo Sala
import { peorEstado } from "../../../hooks/polling/usePolling";
import type { EstadoZona } from "../../ui";
import type { GondolaMonitor } from "../../../services/gondola.service";

export const SEG_SIN_SENAL = 10;
export const ORDEN_ESTADOS: EstadoZona[] = ["QUIEBRE", "MAL_UBICADO", "QUIEBRE_PARCIAL", "DESORDEN", "OK"];

export const resumenGondola = (g: GondolaMonitor) => {
  const estados = g.slots.map((s) => (s.estado_vivo?.estado_actual || "OK") as EstadoZona);
  const peor = peorEstado(estados) as EstadoZona;
  const conteo = ORDEN_ESTADOS.map((e) => ({ e, n: estados.filter((x) => x === e).length })).filter((x) => x.n);
  const senal = !!g.ultimo_latido && (Date.now() - new Date(g.ultimo_latido).getTime()) / 1000 < SEG_SIN_SENAL;
  return { estados, peor, conteo, senal };
};
