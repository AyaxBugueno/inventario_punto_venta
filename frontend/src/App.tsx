// App.tsx — rutas según el mapa de navegación del Monitor OSA
import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { LoginPage } from './pages/LoginPage';
import { authService } from './services/auth.service';
import ProductosPage from './pages/ProductosPage';
import CategoriasPage from './pages/CategoriaPage';
import { InicioPage } from './pages/InicioPage';
import { SalaPage } from './pages/SalaPage';
import { EquipoPage } from './pages/EquipoPage';
import { GondolaDetallePage } from './pages/GondolaDetallePage';
import { AlertasPage } from './pages/AlertasPage';
import { IndicadoresPage } from './pages/IndicadoresPage';
import { ReponedorPage } from './pages/ReponedorPage';
import { PlanogramasPage } from './pages/PlanogramasPage';
import { PlanogramaEditorPage } from './pages/PlanogramaEditorPage';
import { useAuthStore } from './store/useAuthStore';
import {
  UserRole, ROLES_GESTION, TODOS_LOS_ROLES, inicioPorRol,
} from './domain/models/Usuario';
import { BRAND } from './config/brand';

// Las pantallas del punto de venta (POS, ventas, historial de ventas) pertenecen a otro
// sistema y no forman parte del monitor: sus archivos siguen en /pages, pero no tienen ruta.

const ProtectedRoute = ({ allowedRoles }: { allowedRoles: UserRole[] }) => {
  const { user, isAuthenticated } = useAuthStore();
  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(user.rol)) return <Navigate to={inicioPorRol(user.rol)} replace />;
  return <Outlet />;
};

function App() {
  const [isLoading, setIsLoading] = useState(true);
  const { user, isAuthenticated, login, logout } = useAuthStore();

  const sincronizar = async () => {
    try {
      // Asegura la cookie csrftoken: la necesitan todas las acciones (POST/PUT/DELETE)
      await authService.getCsrfToken().catch(() => undefined);
      const userData = await authService.checkAuth();
      login(userData);
      const displayName = userData.username || userData.first_name || userData.email;
      if (displayName) localStorage.setItem('username', displayName);
    } catch {
      logout();
    }
  };

  useEffect(() => {
    sincronizar().finally(() => setIsLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50">
        <p className="text-sm font-medium text-slate-500">Conectando con {BRAND.producto}…</p>
      </div>
    );
  }

  const inicio = inicioPorRol(user?.rol);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login"
          element={!isAuthenticated ? <LoginPage onLoginSuccess={sincronizar} /> : <Navigate to={inicio} replace />} />

        {/* Reposición (celular): todos los roles pueden abrirla; es la portada del reponedor */}
        <Route element={<ProtectedRoute allowedRoles={TODOS_LOS_ROLES} />}>
          <Route path="/reponedor" element={<ReponedorPage />} />
        </Route>

        {/* Jefatura de sala y Administración / TI */}
        <Route element={<ProtectedRoute allowedRoles={ROLES_GESTION} />}>
          <Route path="/inicio" element={<InicioPage />} />
          <Route path="/sala" element={<SalaPage />} />
          {/* Rutas antiguas: Góndolas y Mapa de sala se unieron en Sala */}
          <Route path="/gondolas" element={<Navigate to="/sala?vista=lista" replace />} />
          <Route path="/mapa" element={<Navigate to="/sala" replace />} />
          <Route path="/gondolas/:gondolaId" element={<GondolaDetallePage />} />
          <Route path="/gondolas/:gondolaId/planograma" element={<PlanogramaEditorPage />} />
          <Route path="/alertas" element={<AlertasPage />} />
          <Route path="/indicadores" element={<IndicadoresPage />} />
          <Route path="/planogramas" element={<PlanogramasPage />} />
          <Route path="/equipo" element={<EquipoPage />} />
          <Route path="/productos" element={<ProductosPage />} />
        </Route>

        {/* Solo Administración / TI */}
        <Route element={<ProtectedRoute allowedRoles={[UserRole.ADMIN]} />}>
          <Route path="/categorias" element={<CategoriasPage />} />
        </Route>

        <Route path="/" element={<Navigate to={isAuthenticated ? inicio : "/login"} replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
