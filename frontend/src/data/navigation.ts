// src/data/navigation.ts — menú lateral según el mapa de navegación (por rol)
import {
  LayoutDashboard, BellRing, Map as MapIcon, BarChart3,
  PencilRuler, Package, Tags, Smartphone, Users, type LucideIcon,
} from 'lucide-react';
import { UserRole, ROLES_GESTION, TODOS_LOS_ROLES } from '../domain/models/Usuario';

export interface NavLink {
  label: string;
  path: string;
  icon: LucideIcon;
  allowedRoles: UserRole[];
}

export interface NavSection {
  titulo: string;
  links: NavLink[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    titulo: 'Operación',
    links: [
      { label: 'Inicio', path: '/inicio', icon: LayoutDashboard, allowedRoles: ROLES_GESTION },
      { label: 'Sala', path: '/sala', icon: MapIcon, allowedRoles: ROLES_GESTION },
      { label: 'Alertas', path: '/alertas', icon: BellRing, allowedRoles: ROLES_GESTION },
      { label: 'Indicadores', path: '/indicadores', icon: BarChart3, allowedRoles: ROLES_GESTION },
      { label: 'Vista reposición', path: '/reponedor', icon: Smartphone, allowedRoles: TODOS_LOS_ROLES },
    ],
  },
  {
    titulo: 'Configuración',
    links: [
      { label: 'Planogramas', path: '/planogramas', icon: PencilRuler, allowedRoles: ROLES_GESTION },
      { label: 'Equipo de reposición', path: '/equipo', icon: Users, allowedRoles: ROLES_GESTION },
      { label: 'Productos', path: '/productos', icon: Package, allowedRoles: ROLES_GESTION },
      { label: 'Categorías', path: '/categorias', icon: Tags, allowedRoles: [UserRole.ADMIN] },
    ],
  },
];

// Compatibilidad con código que usaba la lista plana
export const NAV_LINKS: NavLink[] = NAV_SECTIONS.flatMap((s) => s.links);
