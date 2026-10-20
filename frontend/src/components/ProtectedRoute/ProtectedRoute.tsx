// components/ProtectedRoute.tsx
import { Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '../../store/useAuthStore';
import { UserRole } from '../../domain/models/Usuario';

interface ProtectedRouteProps {
  allowedRoles: UserRole[];
}

export const ProtectedRoute = ({ allowedRoles }: ProtectedRouteProps) => {
  const { user, isAuthenticated } = useAuthStore();

  // Si no está autenticado, lo mandamos al login
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  // Si el rol del usuario no está en la lista de permitidos, lo mandamos al inicio (o página 403)
  if (!allowedRoles.includes(user.rol)) {
    return <Navigate to="/pos" replace />; // Redirigimos al POS por defecto si no tiene permisos
  }

  // Si pasa las validaciones, renderiza la ruta hija
  return <Outlet />;
};