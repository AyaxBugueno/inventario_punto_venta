// src/components/organisms/Navbar/Navbar.tsx
import { useState, useRef, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { NAV_LINKS } from "../../../data/navigation";
import { GlobalSearch } from "../GlobalSearch";
import { HamburgerMenu } from "../../molecules/HamburgerMenu";
import { LogoutButton } from "../../molecules/LogoutBtn";
import { User, ChevronDown } from "lucide-react";
import { useAuthStore } from "../../../store/useAuthStore";

export const Navbar = () => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const location = useLocation();
  const profileRef = useRef<HTMLDivElement>(null);

  const { user } = useAuthStore();
  const username =
    user?.username ||
    user?.first_name ||
    localStorage.getItem("username") ||
    "Usuario";

  // Filtramos los links según el rol del usuario activo
  const visibleLinks = NAV_LINKS.filter((link) =>
    user?.rol ? link.allowedRoles.includes(user.rol) : true
  );

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target as Node)
      ) {
        setIsProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <header className="bg-slate-800 border-b border-slate-700 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16 gap-4">
          {/* Logo */}
          <div className="flex-shrink-0 flex items-center">
            <Link
              to="/ventas"
              className="text-white font-bold text-lg tracking-wider flex items-center gap-2"
            >
              <span className="bg-blue-600 text-white p-1.5 rounded-lg text-xs">
                POS
              </span>
              <span className="hidden sm:block">Mi Negocio</span>
            </Link>
          </div>

          {/* Buscador Global */}
          <GlobalSearch />

          {/* Links de Escritorio */}
          <nav className="hidden lg:flex space-x-2">
            {visibleLinks.map((link) => {
              const Icon = link.icon;
              const isActive =
                location.pathname === link.path ||
                (link.path === "/ventas" && location.pathname === "/");
              return (
                <Link
                  key={link.path}
                  to={link.path}
                  className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-blue-600 text-white"
                      : "text-slate-300 hover:bg-slate-700 hover:text-white"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {link.label}
                </Link>
              );
            })}
          </nav>

          {/* Menú de Usuario (Escritorio) */}
          <div className="hidden lg:flex items-center">
            <div className="relative" ref={profileRef}>
              <button
                onClick={() => setIsProfileOpen(!isProfileOpen)}
                className="flex items-center gap-2 text-slate-300 hover:text-white px-3 py-2 rounded-md text-sm font-medium hover:bg-slate-700 transition-colors border border-slate-700"
              >
                <div className="bg-slate-600 p-1 rounded-full">
                  <User className="w-4 h-4 text-blue-400" />
                </div>
                <span className="max-w-[120px] truncate">{username}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isProfileOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isProfileOpen && (
                <div className="absolute right-0 mt-2 w-48 bg-white rounded-md shadow-lg py-1 border border-slate-200 z-50">
                  <div className="px-4 py-2 border-b border-slate-100">
                    <p className="text-xs text-slate-500">Conectado como</p>
                    <p className="text-sm font-bold text-slate-800 truncate">
                      {username}
                    </p>
                  </div>
                  <div className="px-2 py-1">
                    <LogoutButton className="w-full justify-start text-red-600 hover:bg-red-50 hover:text-red-700" />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Botón Hamburguesa (Móvil) */}
          <div className="flex lg:hidden">
            <HamburgerMenu
              isOpen={isMobileMenuOpen}
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            />
          </div>
        </div>
      </div>

      {/* Menú Desplegable Móvil */}
      {isMobileMenuOpen && (
        <nav className="lg:hidden bg-slate-800 border-t border-slate-700 px-3 pt-2 pb-4 space-y-1">
          {visibleLinks.map((link) => {
            const Icon = link.icon;
            const isActive = location.pathname === link.path;
            return (
              <Link
                key={link.path}
                to={link.path}
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-base font-medium ${
                  isActive
                    ? "bg-blue-600 text-white"
                    : "text-slate-300 hover:bg-slate-700 hover:text-white"
                }`}
              >
                <Icon className="w-5 h-5" />
                {link.label}
              </Link>
            );
          })}

          <div className="pt-4 mt-2 border-t border-slate-700">
            <div className="flex items-center gap-3 px-3 py-2 mb-2">
              <div className="bg-slate-700 p-2 rounded-full">
                <User className="w-5 h-5 text-blue-400" />
              </div>
              <div>
                <p className="text-xs text-slate-400">Usuario activo</p>
                <p className="text-sm font-bold text-white">{username}</p>
              </div>
            </div>
            <LogoutButton className="w-full justify-center bg-red-600/10 text-red-400 hover:bg-red-600 hover:text-white py-2" />
          </div>
        </nav>
      )}
    </header>
  );
};