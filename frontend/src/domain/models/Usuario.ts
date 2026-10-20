// Define los mismos strings que usaste en Django
export enum UserRole {
  ADMIN = 'ADMIN',
  VENDEDOR = 'VENDEDOR',
}

export interface Usuario {
  id: number;
  username: string;
  email: string;
  rol: UserRole; // Este es el campo nuevo
  rut?: string;
  first_name?: string;
  last_name?: string;
}