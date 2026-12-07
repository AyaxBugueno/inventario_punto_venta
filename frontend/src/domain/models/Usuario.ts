// Mismos valores que UsuarioCustom.Roles en Django
export const UserRole = {
  ADMIN: "ADMIN",
  JEFATURA: "JEFATURA",
  REPONEDOR: "REPONEDOR",
  VENDEDOR: "VENDEDOR", // rol heredado: se trata como reponedor
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const ROL_ETIQUETA: Record<UserRole, string> = {
  ADMIN: "Administrador / TI",
  JEFATURA: "Jefatura de sala",
  REPONEDOR: "Reposición",
  VENDEDOR: "Reposición",
};

export const ROLES_GESTION: UserRole[] = [UserRole.ADMIN, UserRole.JEFATURA];
export const ROLES_REPOSICION: UserRole[] = [UserRole.REPONEDOR, UserRole.VENDEDOR];
export const TODOS_LOS_ROLES: UserRole[] = [...ROLES_GESTION, ...ROLES_REPOSICION];

/** Pantalla de inicio de cada rol (mapa de navegación). */
export const inicioPorRol = (rol?: UserRole | null): string =>
  rol && ROLES_REPOSICION.includes(rol) ? "/reponedor" : "/inicio";

export interface Usuario {
  id: number;
  username: string;
  email: string;
  rol: UserRole;
  rut?: string;
  first_name?: string;
  last_name?: string;
}
