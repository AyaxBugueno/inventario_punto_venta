import { useCallback, useEffect, useRef, useState } from "react";

/** Ejecuta `cargar` al montar y luego cada `ms` milisegundos. */
export function usePolling<T>(cargar: () => Promise<T>, ms = 3000, deps: unknown[] = []) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [actualizado, setActualizado] = useState<Date | null>(null);
  const ref = useRef(cargar);
  ref.current = cargar;

  const refrescar = useCallback(async () => {
    try {
      const d = await ref.current();
      setDatos(d);
      setError(null);
      setActualizado(new Date());
    } catch (e) {
      setError(e);
    }
  }, []);

  useEffect(() => {
    refrescar();
    const t = setInterval(refrescar, ms);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, refrescar, ...deps]);

  return { datos, error, actualizado, refrescar };
}

/** Peor estado de una lista de zonas (para colorear una góndola). */
const SEVERIDAD: Record<string, number> = { OK: 0, DESORDEN: 1, QUIEBRE_PARCIAL: 2, MAL_UBICADO: 3, QUIEBRE: 4 };
export const peorEstado = (estados: string[]) =>
  estados.reduce((peor, e) => ((SEVERIDAD[e] ?? 0) > (SEVERIDAD[peor] ?? 0) ? e : peor), "OK");
