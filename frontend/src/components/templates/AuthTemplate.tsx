import { type ReactNode } from "react";
import { BellRing, LayoutGrid, ScanEye, ShieldCheck } from "lucide-react";
import { BRAND } from "../../config/brand";
import { BotonTema } from "../ui/BotonTema";

interface AuthTemplateProps {
  children: ReactNode;
  title?: string;
}

const PUNTOS = [
  { icon: ScanEye, texto: "Detecta quiebres de exhibición, facing insuficiente y productos fuera de planograma" },
  { icon: BellRing, texto: "Avisa al personal de reposición con la ubicación exacta" },
  { icon: LayoutGrid, texto: "Compara cada góndola con su planograma vigente" },
  { icon: ShieldCheck, texto: "Las imágenes se procesan dentro de la sucursal" },
];

export const AuthTemplate = ({ children }: AuthTemplateProps) => (
  <div className="grid min-h-screen lg:grid-cols-2">
    <div className="relative hidden overflow-hidden bg-slate-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
      <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-marca-600/15 blur-2xl" />
      <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-slate-800/60" />
      <div className="relative flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-marca-600"><ScanEye className="h-6 w-6" /></div>
        <div>
          <p className="text-lg font-bold">{BRAND.producto}</p>
          <p className="text-xs text-slate-400">{BRAND.cliente}</p>
        </div>
      </div>
      <div className="relative max-w-md">
        <h1 className="text-4xl font-bold leading-tight">Que la góndola avise sola.</h1>
        <p className="mt-3 text-slate-300">{BRAND.bajada}.</p>
        <ul className="mt-8 space-y-4">
          {PUNTOS.map(({ icon: Icon, texto }) => (
            <li key={texto} className="flex items-start gap-3 text-sm text-slate-200">
              <span className="rounded-lg bg-slate-800 p-1.5"><Icon className="h-4 w-4 text-marca-400" /></span>
              {texto}
            </li>
          ))}
        </ul>
      </div>
      <p className="relative text-xs text-slate-500">© {BRAND.anio} {BRAND.equipo}</p>
    </div>

    <div className="relative flex items-center justify-center bg-slate-50 px-4 py-12">
      <BotonTema className="absolute right-4 top-4 text-slate-500 hover:bg-slate-100" />
      <div className="w-full max-w-sm space-y-6">
        <div className="flex items-center gap-3 lg:hidden">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-marca-600 text-white"><ScanEye className="h-5 w-5" /></div>
          <div>
            <p className="font-bold text-slate-900">{BRAND.producto}</p>
            <p className="text-xs text-slate-500">{BRAND.cliente}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  </div>
);
