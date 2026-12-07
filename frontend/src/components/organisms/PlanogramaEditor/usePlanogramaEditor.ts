import { useCallback, useMemo, useReducer } from "react";
import type { PlanogramaEditor, SlotPayload, Visibilidad } from "../../../services/planograma.service";
import { redondear, type Rect } from "./geometry";

/** Una zona del planograma tal como se edita en pantalla (coordenadas normalizadas). */
export interface Zona extends Rect {
  uid: string; // identificador local; no es el id de la base de datos
  productoId: number | null;
  productoNombre: string;
  productoCodigo: string;
  stock: number | null;
  facing: number;
  minimo: number;
  visibilidad: Visibilidad;
}

export interface Umbrales {
  apertura: number;
  cierre: number;
}

interface Instantanea {
  zonas: Zona[];
  umbrales: Umbrales;
}

interface Estado {
  presente: Instantanea;
  pasado: Instantanea[];
  futuro: Instantanea[];
  baseline: string; // lo último guardado/cargado; sirve para saber si hay cambios
  ultimaClave: string | null;
  ultimoTiempo: number;
}

type Accion =
  | { tipo: "CARGAR"; instantanea: Instantanea }
  | { tipo: "GESTO_INICIO" }
  | { tipo: "ACTUALIZAR"; uid: string; parche: Partial<Zona>; clave?: string; t: number }
  | { tipo: "AGREGAR"; zona: Zona }
  | { tipo: "ELIMINAR"; uid: string }
  | { tipo: "UMBRALES"; umbrales: Umbrales; clave: string; t: number }
  | { tipo: "DESHACER" }
  | { tipo: "REHACER" }
  | { tipo: "MARCAR_GUARDADO" };

const MAX_HISTORIAL = 100;
const VENTANA_AGRUPAR_MS = 900;

const serializar = (i: Instantanea) =>
  JSON.stringify([
    i.umbrales,
    i.zonas.map((z) => [z.productoId, z.facing, z.minimo, z.visibilidad, z.x0, z.y0, z.x1, z.y1]),
  ]);

const vacia: Instantanea = { zonas: [], umbrales: { apertura: 3, cierre: 2 } };

const inicial: Estado = {
  presente: vacia,
  pasado: [],
  futuro: [],
  baseline: serializar(vacia),
  ultimaClave: null,
  ultimoTiempo: 0,
};

/** Guarda el presente en el historial (sin pasarse del máximo) y descarta el "rehacer". */
function empujar(e: Estado): Pick<Estado, "pasado" | "futuro"> {
  return { pasado: [...e.pasado, e.presente].slice(-MAX_HISTORIAL), futuro: [] };
}

function reducir(e: Estado, a: Accion): Estado {
  switch (a.tipo) {
    case "CARGAR":
      return { ...inicial, presente: a.instantanea, baseline: serializar(a.instantanea) };

    // Un arrastre completo = un solo paso de "deshacer": se registra al comenzar el gesto.
    case "GESTO_INICIO":
      return { ...e, ...empujar(e), ultimaClave: null };

    case "ACTUALIZAR": {
      const agrupar = a.clave !== undefined && a.clave === e.ultimaClave && a.t - e.ultimoTiempo < VENTANA_AGRUPAR_MS;
      const historial = a.clave !== undefined && !agrupar ? empujar(e) : {};
      return {
        ...e,
        ...historial,
        presente: {
          ...e.presente,
          zonas: e.presente.zonas.map((z) => (z.uid === a.uid ? { ...z, ...a.parche } : z)),
        },
        ultimaClave: a.clave ?? e.ultimaClave,
        ultimoTiempo: a.t,
      };
    }

    case "AGREGAR":
      return {
        ...e,
        ...empujar(e),
        presente: { ...e.presente, zonas: [...e.presente.zonas, a.zona] },
        ultimaClave: null,
      };

    case "ELIMINAR":
      return {
        ...e,
        ...empujar(e),
        presente: { ...e.presente, zonas: e.presente.zonas.filter((z) => z.uid !== a.uid) },
        ultimaClave: null,
      };

    case "UMBRALES": {
      const agrupar = a.clave === e.ultimaClave && a.t - e.ultimoTiempo < VENTANA_AGRUPAR_MS;
      return {
        ...e,
        ...(agrupar ? {} : empujar(e)),
        presente: { ...e.presente, umbrales: a.umbrales },
        ultimaClave: a.clave,
        ultimoTiempo: a.t,
      };
    }

    case "DESHACER": {
      const anterior = e.pasado[e.pasado.length - 1];
      if (!anterior) return e;
      return {
        ...e,
        presente: anterior,
        pasado: e.pasado.slice(0, -1),
        futuro: [e.presente, ...e.futuro],
        ultimaClave: null,
      };
    }

    case "REHACER": {
      const siguiente = e.futuro[0];
      if (!siguiente) return e;
      return {
        ...e,
        presente: siguiente,
        pasado: [...e.pasado, e.presente],
        futuro: e.futuro.slice(1),
        ultimaClave: null,
      };
    }

    case "MARCAR_GUARDADO":
      return { ...e, baseline: serializar(e.presente) };
  }
}

let contador = 0;
export const nuevoUid = () => `z${++contador}`;

export function zonaDesdeServidor(s: PlanogramaEditor["slots"][number]): Zona {
  return {
    uid: `s${s.id}`,
    productoId: s.producto_esperado,
    productoNombre: s.producto_nombre,
    productoCodigo: s.producto_codigo,
    stock: s.stock_actual,
    facing: s.facing_esperado,
    minimo: s.minimo_visible,
    visibilidad: s.visibilidad ?? "COMPLETA",
    x0: s.roi_x_min,
    y0: s.roi_y_min,
    x1: s.roi_x_max,
    y1: s.roi_y_max,
  };
}

export function zonaNueva(rect: Rect): Zona {
  return {
    uid: nuevoUid(),
    productoId: null,
    productoNombre: "",
    productoCodigo: "",
    stock: null,
    facing: 1,
    minimo: 1,
    // Por defecto: la franja superior se ve completa; más abajo, la cámara solo ve el frente
    visibilidad: rect.y0 < 0.3 ? "COMPLETA" : "FRONTAL",
    ...rect,
  };
}

export function aPayload(zonas: Zona[]): SlotPayload[] {
  return zonas.flatMap((z) =>
    z.productoId === null
      ? []
      : [
          {
            producto_esperado: z.productoId,
            facing_esperado: z.facing,
            minimo_visible: z.minimo,
            visibilidad: z.visibilidad,
            roi_x_min: redondear(z.x0),
            roi_y_min: redondear(z.y0),
            roi_x_max: redondear(z.x1),
            roi_y_max: redondear(z.y1),
          },
        ],
  );
}

export function usePlanogramaEditor() {
  const [estado, despachar] = useReducer(reducir, inicial);

  const cargar = useCallback((p: PlanogramaEditor) => {
    despachar({
      tipo: "CARGAR",
      instantanea: {
        zonas: p.slots.map(zonaDesdeServidor),
        umbrales: { apertura: p.umbral_apertura_snapshots, cierre: p.umbral_cierre_snapshots },
      },
    });
  }, []);

  const iniciarGesto = useCallback(() => despachar({ tipo: "GESTO_INICIO" }), []);

  /**
   * `clave` agrupa ediciones seguidas del mismo campo (p. ej. teclear un número) en un solo
   * paso de deshacer. Sin `clave` no se toca el historial (se usa durante un arrastre,
   * cuyo paso ya se registró con iniciarGesto).
   */
  const actualizarZona = useCallback((uid: string, parche: Partial<Zona>, clave?: string) => {
    despachar({ tipo: "ACTUALIZAR", uid, parche, clave, t: performance.now() });
  }, []);

  /** Edición puntual (p. ej. elegir otro producto): siempre es un paso propio de deshacer. */
  const editarZona = useCallback((uid: string, parche: Partial<Zona>) => {
    despachar({ tipo: "ACTUALIZAR", uid, parche, clave: `d${++contador}`, t: performance.now() });
  }, []);

  const agregarZona = useCallback((zona: Zona) => despachar({ tipo: "AGREGAR", zona }), []);
  const eliminarZona = useCallback((uid: string) => despachar({ tipo: "ELIMINAR", uid }), []);
  const cambiarUmbrales = useCallback(
    (umbrales: Umbrales, clave: string) => despachar({ tipo: "UMBRALES", umbrales, clave, t: performance.now() }),
    [],
  );
  const deshacer = useCallback(() => despachar({ tipo: "DESHACER" }), []);
  const rehacer = useCallback(() => despachar({ tipo: "REHACER" }), []);
  const marcarGuardado = useCallback(() => despachar({ tipo: "MARCAR_GUARDADO" }), []);

  const sucio = useMemo(() => serializar(estado.presente) !== estado.baseline, [estado.presente, estado.baseline]);

  return {
    zonas: estado.presente.zonas,
    umbrales: estado.presente.umbrales,
    sucio,
    puedeDeshacer: estado.pasado.length > 0,
    puedeRehacer: estado.futuro.length > 0,
    cargar,
    iniciarGesto,
    actualizarZona,
    editarZona,
    agregarZona,
    eliminarZona,
    cambiarUmbrales,
    deshacer,
    rehacer,
    marcarGuardado,
  };
}
