// frontend/src/components/templates/MainTemplate.tsx
// Estructura común de las pantallas de gestión: menú lateral por rol + encabezado de página.
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { LogOut, Menu, ScanEye, X } from "lucide-react";
import { NAV_SECTIONS } from "../../data/navigation";
import { useAuthStore } from "../../store/useAuthStore";
import { ROL_ETIQUETA } from "../../domain/models/Usuario";
import { authService } from "../../services/auth.service";
import { BRAND } from "../../config/brand";
import { cx } from "../ui";
import { BotonTema } from "../ui/BotonTema";

interface MainTemplateProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
}

export const Logo = ({ claro = false }: { claro?: boolean }) => (
  <div className="flex items-center gap-2.5">
    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-marca-600 text-white shadow-sm">
      <ScanEye className="h-5 w-5" />
    </div>
    <div className="leading-tight">
      <p className={cx("text-sm font-bold", claro ? "text-white" : "text-slate-900")}>{BRAND.producto}</p>
      <p className={cx("text-[11px]", claro ? "text-slate-300" : "text-slate-500")}>{BRAND.cliente}</p>
    </div>
  </div>
);

export const cerrarSesion = async () => {
  try {
    await authService.logout();
  } finally {
    useAuthStore.getState().logout();
    window.location.href = "/login";
  }
};

const Sidebar = ({ onNavigate }: { onNavigate?: () => void }) => {
  const { user } = useAuthStore();
  const { pathname } = useLocation();
  const nombre = [user?.first_name, user?.last_name].filter(Boolean).join(" ") || user?.username || "Usuario";

  return (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white">
      <div className="px-5 py-5"><Logo /></div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-2">
        {NAV_SECTIONS.map((sec) => {
          const links = sec.links.filter((l) => !user?.rol || l.allowedRoles.includes(user.rol));
          if (!links.length) return null;
          return (
            <div key={sec.titulo}>
              <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{sec.titulo}</p>
              <div className="space-y-0.5">
                {links.map((l) => {
                  const activo = pathname === l.path || pathname.startsWith(l.path + "/")
                    // El detalle de una góndola pertenece al módulo Sala
                    || (l.path === "/sala" && pathname.startsWith("/gondolas/") && !pathname.endsWith("/planograma"));
                  const Icon = l.icon;
                  return (
                    <Link key={l.path} to={l.path} onClick={onNavigate}
                      className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
                        activo ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900")}>
                      <Icon className={cx("h-4 w-4", activo ? "text-marca-600" : "text-slate-400")} />
                      {l.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="border-t border-slate-200 p-3">
        <div className="flex items-center gap-2 rounded-lg px-2 py-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">
            {nombre.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">{nombre}</p>
            <p className="truncate text-[11px] text-slate-500">{user?.rol ? ROL_ETIQUETA[user.rol] : ""}</p>
          </div>
          <BotonTema className="text-slate-500 hover:bg-slate-100" />
          <button onClick={cerrarSesion} title="Cerrar sesión"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const MainTemplate = ({ children, title, subtitle, actions }: MainTemplateProps) => {
  const [abierto, setAbierto] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setAbierto(false), [pathname]);

  return (
    <div className="flex min-h-screen w-full bg-slate-50">
      {/* Menú lateral de escritorio */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block"><Sidebar /></aside>

      {/* Menú lateral móvil */}
      {abierto && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setAbierto(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 shadow-xl">
            <button onClick={() => setAbierto(false)} className="absolute right-3 top-5 z-10 rounded-md p-1 text-slate-500 cursor-pointer">
              <X className="h-5 w-5" />
            </button>
            <Sidebar onNavigate={() => setAbierto(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => setAbierto(true)} className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer">
            <Menu className="h-5 w-5" />
          </button>
          <Logo />
          <BotonTema className="ml-auto text-slate-500 hover:bg-slate-100" />
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {(title || actions) && (
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                {title && <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>}
                {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
              </div>
              {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
};
