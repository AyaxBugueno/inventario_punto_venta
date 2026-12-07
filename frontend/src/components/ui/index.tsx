// Piezas visuales compartidas del Monitor OSA
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export type TipoAlerta = "QUIEBRE" | "QUIEBRE_PARCIAL" | "DESORDEN" | "MAL_UBICADO";
export type EstadoZona = "OK" | TipoAlerta;
export type Criticidad = "CRITICA" | "ALTA" | "MEDIA" | "BAJA";

export const TEXTO_ESTADO: Record<EstadoZona, string> = {
  OK: "Correcto",
  QUIEBRE: "Quiebre de exhibición",
  QUIEBRE_PARCIAL: "Facing insuficiente",
  DESORDEN: "Desorden",
  MAL_UBICADO: "Fuera de planograma",
};
export const TEXTO_ACCION: Record<TipoAlerta, string> = {
  QUIEBRE: "Reponer producto",
  QUIEBRE_PARCIAL: "Completar facing",
  DESORDEN: "Ordenar y carear",
  MAL_UBICADO: "Mover a su lugar",
};
export const CHIP_ESTADO: Record<EstadoZona, string> = {
  OK: "bg-marca-50 text-marca-800 ring-marca-200",
  QUIEBRE: "bg-red-50 text-red-700 ring-red-200",
  QUIEBRE_PARCIAL: "bg-amber-50 text-amber-800 ring-amber-200",
  DESORDEN: "bg-orange-50 text-orange-800 ring-orange-200",
  MAL_UBICADO: "bg-violet-50 text-violet-800 ring-violet-200",
};
export const PUNTO_ESTADO: Record<EstadoZona, string> = {
  OK: "bg-marca-500", QUIEBRE: "bg-red-500", QUIEBRE_PARCIAL: "bg-amber-500",
  DESORDEN: "bg-orange-500", MAL_UBICADO: "bg-violet-500",
};
export const CHIP_CRITICIDAD: Record<Criticidad, string> = {
  CRITICA: "bg-red-600 text-white ring-red-600",
  ALTA: "bg-orange-500 text-white ring-orange-500",
  MEDIA: "bg-amber-100 text-amber-900 ring-amber-300",
  BAJA: "bg-slate-100 text-slate-700 ring-slate-200",
};
export const TEXTO_CRITICIDAD: Record<Criticidad, string> = {
  CRITICA: "Crítica", ALTA: "Alta", MEDIA: "Media", BAJA: "Baja",
};

export const Chip = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", className)}>
    {children}
  </span>
);

export const EstadoChip = ({ estado }: { estado: EstadoZona }) => (
  <Chip className={CHIP_ESTADO[estado]}>
    <span className={cx("h-1.5 w-1.5 rounded-full", PUNTO_ESTADO[estado])} />
    {TEXTO_ESTADO[estado]}
  </Chip>
);

export const CriticidadChip = ({ nivel }: { nivel: Criticidad }) => (
  <Chip className={CHIP_CRITICIDAD[nivel]}>{TEXTO_CRITICIDAD[nivel]}</Chip>
);

export const Card = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cx("rounded-2xl border border-slate-200 bg-white shadow-sm dark:shadow-none", className)}>{children}</div>
);

export const CardHeader = ({ titulo, bajada, accion, icon: Icon }: {
  titulo: string; bajada?: string; accion?: ReactNode; icon?: LucideIcon;
}) => (
  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
    <div className="flex items-start gap-3">
      {Icon && (
        <div className="mt-0.5 rounded-lg bg-slate-100 p-2 text-slate-600"><Icon className="h-4 w-4" /></div>
      )}
      <div>
        <h2 className="text-sm font-semibold text-slate-900">{titulo}</h2>
        {bajada && <p className="mt-0.5 text-xs text-slate-500">{bajada}</p>}
      </div>
    </div>
    {accion}
  </div>
);

export const Kpi = ({ etiqueta, valor, detalle, icon: Icon, tono = "marca" }: {
  etiqueta: string; valor: ReactNode; detalle?: ReactNode; icon: LucideIcon;
  tono?: "marca" | "rojo" | "ambar" | "slate";
}) => {
  const tonos = {
    marca: "bg-slate-100 text-slate-600",
    rojo: "bg-red-50 text-red-600",
    ambar: "bg-amber-50 text-amber-600",
    slate: "bg-slate-100 text-slate-600",
  };
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{etiqueta}</p>
        <div className={cx("rounded-lg p-2", tonos[tono])}><Icon className="h-4 w-4" /></div>
      </div>
      <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{valor}</p>
      {detalle && <p className="mt-1 text-xs text-slate-500">{detalle}</p>}
    </Card>
  );
};

export const Vacio = ({ titulo, texto, icon: Icon }: { titulo: string; texto?: string; icon: LucideIcon }) => (
  <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
    <div className="rounded-full bg-slate-100 p-3 text-slate-500"><Icon className="h-6 w-6" /></div>
    <p className="text-sm font-semibold text-slate-800">{titulo}</p>
    {texto && <p className="max-w-sm text-xs text-slate-500">{texto}</p>}
  </div>
);

export const Boton = ({ children, onClick, variante = "primario", disabled, className, type = "button", title }: {
  children: ReactNode; onClick?: () => void; variante?: "primario" | "secundario" | "fantasma" | "peligro";
  disabled?: boolean; className?: string; type?: "button" | "submit"; title?: string;
}) => {
  const v = {
    primario: "bg-slate-900 text-white hover:bg-slate-700 shadow-sm dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white",
    secundario: "bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50",
    fantasma: "text-slate-600 hover:bg-slate-100",
    peligro: "bg-white text-red-600 ring-1 ring-inset ring-red-200 hover:bg-red-50",
  };
  return (
    <button type={type} title={title} onClick={onClick} disabled={disabled}
      className={cx("inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer", v[variante], className)}>
      {children}
    </button>
  );
};

export const Segmentado = <T extends string | number>({ opciones, valor, onChange }: {
  opciones: { valor: T; texto: string }[]; valor: T; onChange: (v: T) => void;
}) => (
  <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
    {opciones.map((o) => (
      <button key={String(o.valor)} onClick={() => onChange(o.valor)}
        className={cx("rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer",
          valor === o.valor ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white" : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200")}>
        {o.texto}
      </button>
    ))}
  </div>
);

// ---------- formato ----------
export const clp = (v: number | string) =>
  new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(Number(v) || 0);

export const minutosTexto = (min: number | null | undefined) => {
  if (min === null || min === undefined) return "—";
  if (min < 1) return `${Math.max(Math.round(min * 60), 0)} s`;
  if (min < 60) return `${Math.round(min)} min`;
  return `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`;
};

export const haceCuanto = (iso: string | null | undefined) => {
  if (!iso) return "—";
  return minutosTexto((Date.now() - new Date(iso).getTime()) / 60000);
};

export const ubicacionTexto = (codigo: string, nivel: number, posicion: number) =>
  `${codigo} · Nivel ${nivel} · Posición ${posicion}`;

/** Clases de botón para usar en <Link>. */
export const claseBoton = {
  primario: "inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white",
  secundario: "inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50",
  fantasma: "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100",
  enlace: "text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline dark:hover:text-white",
};
