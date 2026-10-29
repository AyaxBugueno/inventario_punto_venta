// Geometría del editor. Todo en coordenadas NORMALIZADAS (0..1) sobre el frame,
// las mismas que usa el backend (roi_x_min, roi_y_min, roi_x_max, roi_y_max).

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Misma regla que el backend: una zona no puede medir menos del 2% por lado. */
export const LADO_MINIMO = 0.02;

/** Distancia (en fracción del frame) a la que una arista "se pega" a otra. */
export const UMBRAL_IMAN = 0.012;

export type Asa = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export const ASAS: Asa[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Redondea a 4 decimales: evita ruido de coma flotante en pantalla y en el JSON. */
export const redondear = (v: number) => Math.round(v * 10000) / 10000;

export const ancho = (r: Rect) => r.x1 - r.x0;
export const alto = (r: Rect) => r.y1 - r.y0;

/** Normaliza un rectángulo arrastrado en cualquier dirección (esquinas invertidas). */
export function desdeEsquinas(ax: number, ay: number, bx: number, by: number): Rect {
  return {
    x0: clamp(Math.min(ax, bx), 0, 1),
    y0: clamp(Math.min(ay, by), 0, 1),
    x1: clamp(Math.max(ax, bx), 0, 1),
    y1: clamp(Math.max(ay, by), 0, 1),
  };
}

/** Desplaza el rectángulo sin cambiar su tamaño; no se sale del frame. */
export function mover(r: Rect, dx: number, dy: number): Rect {
  const w = ancho(r);
  const h = alto(r);
  const x0 = clamp(r.x0 + dx, 0, 1 - w);
  const y0 = clamp(r.y0 + dy, 0, 1 - h);
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

/** Arrastra una asa (arista o esquina). Respeta el frame y el tamaño mínimo. */
export function redimensionar(r: Rect, asa: Asa, dx: number, dy: number): Rect {
  let { x0, y0, x1, y1 } = r;
  if (asa.includes('w')) x0 = clamp(x0 + dx, 0, x1 - LADO_MINIMO);
  if (asa.includes('e')) x1 = clamp(x1 + dx, x0 + LADO_MINIMO, 1);
  if (asa.includes('n')) y0 = clamp(y0 + dy, 0, y1 - LADO_MINIMO);
  if (asa.includes('s')) y1 = clamp(y1 + dy, y0 + LADO_MINIMO, 1);
  return { x0, y0, x1, y1 };
}

// ---------------------------------------------------------------- imanes
const lineasX = (otras: Rect[]) => [0, 1, ...otras.flatMap((o) => [o.x0, o.x1])];
const lineasY = (otras: Rect[]) => [0, 1, ...otras.flatMap((o) => [o.y0, o.y1])];

/** Devuelve la corrección (delta) que acerca `valor` a la línea más cercana, o 0. */
function correccion(valor: number, lineas: number[]): number {
  let mejor = 0;
  let distancia = UMBRAL_IMAN;
  for (const l of lineas) {
    const d = Math.abs(l - valor);
    if (d < distancia) {
      distancia = d;
      mejor = l - valor;
    }
  }
  return mejor;
}

/** Imán al mover: pega cualquiera de las dos aristas (por eje) a las demás zonas o al borde. */
export function imantarMovimiento(r: Rect, otras: Rect[]): Rect {
  const cx = [correccion(r.x0, lineasX(otras)), correccion(r.x1, lineasX(otras))].filter((c) => c !== 0);
  const cy = [correccion(r.y0, lineasY(otras)), correccion(r.y1, lineasY(otras))].filter((c) => c !== 0);
  const dx = cx.length ? cx.reduce((a, b) => (Math.abs(a) <= Math.abs(b) ? a : b)) : 0;
  const dy = cy.length ? cy.reduce((a, b) => (Math.abs(a) <= Math.abs(b) ? a : b)) : 0;
  return mover(r, dx, dy);
}

/** Imán al redimensionar: solo las aristas que se están moviendo. */
export function imantarRedimension(r: Rect, asa: Asa, otras: Rect[]): Rect {
  let { x0, y0, x1, y1 } = r;
  if (asa.includes('w')) x0 = clamp(x0 + correccion(x0, lineasX(otras)), 0, x1 - LADO_MINIMO);
  if (asa.includes('e')) x1 = clamp(x1 + correccion(x1, lineasX(otras)), x0 + LADO_MINIMO, 1);
  if (asa.includes('n')) y0 = clamp(y0 + correccion(y0, lineasY(otras)), 0, y1 - LADO_MINIMO);
  if (asa.includes('s')) y1 = clamp(y1 + correccion(y1, lineasY(otras)), y0 + LADO_MINIMO, 1);
  return { x0, y0, x1, y1 };
}

// ---------------------------------------------------------------- solapes
/**
 * Fracción de la zona MÁS PEQUEÑA que queda cubierta por la otra (0..1).
 * Dos zonas que solo se tocan en el borde dan 0.
 */
export function solapamiento(a: Rect, b: Rect): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const menor = Math.min(ancho(a) * alto(a), ancho(b) * alto(b));
  return menor > 0 ? (w * h) / menor : 0;
}

/** Por encima de esto se avisa al usuario (el motor asigna cada detección a UNA sola zona). */
export const UMBRAL_SOLAPE = 0.15;

// ---------------------------------------------------------------- niveles
/**
 * Calcula nivel (fila, de arriba abajo) y posición (izquierda → derecha) igual que
 * el backend (gondolas/planogramas.py → asignar_niveles_y_posiciones). Sirve para
 * mostrar etiquetas "N1·P2" en vivo mientras se arrastra; el servidor recalcula
 * el valor definitivo al guardar.
 */
export function asignarNiveles(rects: Rect[]): Array<{ nivel: number; posicion: number }> {
  const indices = rects.map((_, i) => i);
  const cy = (i: number) => (rects[i].y0 + rects[i].y1) / 2;
  const cx = (i: number) => (rects[i].x0 + rects[i].x1) / 2;
  indices.sort((a, b) => cy(a) - cy(b));

  const filas: number[][] = [];
  for (const i of indices) {
    const fila = filas[filas.length - 1];
    if (fila) {
      const ref = rects[fila[0]];
      if (ref.y0 <= cy(i) && cy(i) <= ref.y1) {
        fila.push(i);
        continue;
      }
    }
    filas.push([i]);
  }

  const resultado = rects.map(() => ({ nivel: 0, posicion: 0 }));
  filas.forEach((fila, f) => {
    fila.sort((a, b) => cx(a) - cx(b));
    fila.forEach((i, p) => {
      resultado[i] = { nivel: f + 1, posicion: p + 1 };
    });
  });
  return resultado;
}
