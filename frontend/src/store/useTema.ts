// Tema claro / oscuro. Se guarda en el navegador y se aplica con la clase "dark" en <html>.
import { create } from "zustand";

type Tema = "claro" | "oscuro";
const CLAVE = "monitor-tema";

const inicial = (): Tema => {
  try {
    const t = localStorage.getItem(CLAVE);
    if (t === "claro" || t === "oscuro") return t;
  } catch { /* sin almacenamiento */ }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro";
};

export const aplicarTema = (t: Tema) => document.documentElement.classList.toggle("dark", t === "oscuro");

export const useTema = create<{ tema: Tema; alternar: () => void }>((set, get) => ({
  tema: inicial(),
  alternar: () => {
    const t: Tema = get().tema === "oscuro" ? "claro" : "oscuro";
    try { localStorage.setItem(CLAVE, t); } catch { /* sin almacenamiento */ }
    aplicarTema(t);
    set({ tema: t });
  },
}));

aplicarTema(useTema.getState().tema);
