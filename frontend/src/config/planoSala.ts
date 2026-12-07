// Plano referencial de la sala vista desde arriba (coordenadas normalizadas 0..1).
// Las caras de góndola las ubica el backend (manage.py preparar_plano) con estos mismos parámetros.
export const X0 = 0.17, PASO = 0.12, COLUMNA = 0.06;
export const TRAMOS = [{ y: 0.2, alto: 0.26 }, { y: 0.48, alto: 0.26 }];

export const PASILLOS = ["Desayuno", "Despensa", "Snacks y dulces", "Bebidas y licores", "Hogar y cuidado personal"];

export type TonoZona = "carne" | "fresco" | "frio" | "pan" | "servicio" | "caja";
export interface Zona { nombre: string; x: number; y: number; ancho: number; alto: number; tono: TonoZona; detalle?: string }

export const ZONAS: Zona[] = [
  { nombre: "Carnicería TodoCarnes", detalle: "Mesón de atención", x: 0.03, y: 0.03, ancho: 0.3, alto: 0.1, tono: "carne" },
  { nombre: "Panadería y pastelería", x: 0.35, y: 0.03, ancho: 0.2, alto: 0.1, tono: "pan" },
  { nombre: "Lácteos y refrigerados", detalle: "Muro de frío", x: 0.57, y: 0.03, ancho: 0.24, alto: 0.1, tono: "frio" },
  { nombre: "Bodega", detalle: "Acceso personal", x: 0.84, y: 0.03, ancho: 0.13, alto: 0.27, tono: "servicio" },
  { nombre: "Frutas y verduras", x: 0.03, y: 0.18, ancho: 0.1, alto: 0.58, tono: "fresco" },
  { nombre: "Congelados", detalle: "Islas de frío", x: 0.88, y: 0.35, ancho: 0.09, alto: 0.41, tono: "frio" },
  { nombre: "Cajas", x: 0.32, y: 0.85, ancho: 0.5, alto: 0.11, tono: "caja" },
];

// Columnas de estantería (cada una tiene dos caras: una por pasillo)
export const COLUMNAS = Array.from({ length: PASILLOS.length + 1 }, (_, k) => ({ x: X0 + k * PASO, ancho: COLUMNA }));
// Rótulo de cada pasillo, centrado entre dos columnas
export const ROTULOS = PASILLOS.map((nombre, i) => ({ numero: i + 1, nombre, x: X0 + i * PASO + COLUMNA, ancho: PASO - COLUMNA }));
export const ENTRADA = { x: 0.03, y: 0.86, ancho: 0.17, alto: 0.11 };
