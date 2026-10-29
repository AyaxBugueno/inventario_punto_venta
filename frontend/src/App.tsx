// App.tsx
import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { LoginPage } from './pages/LoginPage';
import { ComponentsShowcase } from './pages/ComponentsShowcase';
import { authService } from './services/auth.service';
import ProductosPage from './pages/ProductosPage';
import POSPage from './pages/POSpage';
import CategoriasPage from './pages/CategoriaPage';
import DashboardPage from './pages/DashboardPage';
import HistorialVentasPage from './pages/HistorialVentasPage';
import { MonitorGondolasPage } from './pages/MonitorGondolasPage';
import { PlanogramaEditorPage } from './pages/PlanogramaEditorPage'; // Asegúrate de tener esta página creada
// Importamos el almacén global de Zustand y los Roles tipados
import { useAuthStore } from './store/useAuthStore'; 
import { UserRole } from './domain/models/Usuario';

// ==========================================
// COMPONENTE GUARDIÁN (ProtectedRoute)
// ==========================================
interface ProtectedRouteProps {
  allowedRoles: UserRole[];
}

const ProtectedRoute = ({ allowedRoles }: ProtectedRouteProps) => {
  const { user, isAuthenticated } = useAuthStore();

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(user.rol)) {
    // Si no tiene el rol permitido, lo redirigimos a su panel por defecto
    return <Navigate to="/ventas" replace />;
  }

  // Si cumple con todo, renderiza la página hija correspondiente
  return <Outlet />;
};

// ==========================================
// COMPONENTE PRINCIPAL (App)
// ==========================================
function App() {
  const [isLoading, setIsLoading] = useState(true);
  // Extraemos las acciones y estados globales de Zustand
  const { user, isAuthenticated, login, logout } = useAuthStore();

  const handleLogin = async () => {
    try {
      const userData = await authService.checkAuth();
      login(userData); // Sincroniza el usuario en Zustand global de inmediato
      
      const displayName = userData.username || userData.first_name || userData.email;
      if (displayName) {
        localStorage.setItem('username', displayName);
      }
    } catch (error) {
      logout();
    }
  };

  useEffect(() => {
    const initAuth = async () => {
      try {
        const userData = await authService.checkAuth();
        login(userData); // Sincroniza el usuario en Zustand global al cargar la app
        
        const displayName = userData.username || userData.first_name || userData.email;
        if (displayName) {
          localStorage.setItem('username', displayName);
        }
      } catch (error) {
        logout();
      } finally {
        setIsLoading(false);
      }
    };
    initAuth();
  }, [login, logout]);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p className="text-slate-500 font-medium">Sincronizando con la farmacia...</p>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        
        {/* Ruta Pública: Login */}
        <Route 
          path='/login' 
          element={!isAuthenticated ? <LoginPage onLoginSuccess={handleLogin} /> : <Navigate to="/ventas" />} 
        />

        {/* 🛡️ GRUPO 1: Rutas Protegidas Compartidas (ADMINISTRADOR y VENDEDOR) */}
        <Route element={<ProtectedRoute allowedRoles={[UserRole.ADMIN, UserRole.VENDEDOR]} />}>
          <Route path='/ventas' element={<DashboardPage />} />
          <Route path='/pos' element={<POSPage />} />
          <Route path='/showcase' element={<ComponentsShowcase />} />
        </Route>

        {/* 🛡️ GRUPO 2: Rutas Estrictas de Gestión (Solo ADMINISTRADOR) */}
        <Route element={<ProtectedRoute allowedRoles={[UserRole.ADMIN]} />}>
          <Route path='/ventas/historial' element={<HistorialVentasPage />} />
          <Route path='/productos' element={<ProductosPage />} />
          <Route path='/categorias' element={<CategoriasPage />} />
          <Route path='/gondolas' element={<MonitorGondolasPage />} />
          <Route path='/gondolas/:gondolaId/planograma' element={<PlanogramaEditorPage />} />
        </Route>

        {/* Redirección de la raíz del sitio */}
        <Route 
          path='/' 
          element={<Navigate to={isAuthenticated ? "/ventas" : "/login"} />} 
        />

        {/* Comodín para capturar cualquier URL inválida y no romper la UI */}
        <Route path="*" element={<Navigate to="/" replace />} />

      </Routes>
    </BrowserRouter>
  );
}

export default App;