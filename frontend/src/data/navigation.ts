// src/data/navigation.ts
import { 
  LayoutDashboard, 
  History, 
  Package, 
  Tags, 
  ShoppingCart,
  ScanEye,
  LucideIcon, 
} from 'lucide-react';
import { UserRole } from '../domain/models/Usuario';

export interface NavLink {
  label: string;
  path: string;
  icon: LucideIcon;
  allowedRoles: UserRole[];
}

export const NAV_LINKS: NavLink[] = [
  { 
    label: 'Ventas', 
    path: '/ventas', 
    icon: LayoutDashboard,
    allowedRoles: [UserRole.ADMIN, UserRole.VENDEDOR]
  },
  {
    label: 'Góndolas',
    path: '/gondolas',
    icon: ScanEye,
    allowedRoles: [UserRole.ADMIN]
  },
  { 
    label: 'Punto de venta', 
    path: '/pos', 
    icon: ShoppingCart,
    allowedRoles: [UserRole.ADMIN, UserRole.VENDEDOR]
  },
  { 
    label: 'Historial de Ventas', 
    path: '/ventas/historial', 
    icon: History,
    allowedRoles: [UserRole.ADMIN]
  },
  { 
    label: 'Productos', 
    path: '/productos', 
    icon: Package,
    allowedRoles: [UserRole.ADMIN]
  },
  { 
    label: 'Categorias', 
    path: '/categorias', 
    icon: Tags,
    allowedRoles: [UserRole.ADMIN]
  },
];