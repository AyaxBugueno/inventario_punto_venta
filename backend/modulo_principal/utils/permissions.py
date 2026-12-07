from rest_framework.permissions import BasePermission

class EsAdministrador(BasePermission):
    """
    Permite el acceso solo a los usuarios con el rol de ADMINISTRADOR.
    """
    message = "No tienes permisos de Administrador para realizar esta acción."

    def has_permission(self, request, view):
        return bool(
            request.user.es_administrador
        )

class EsVendedorOAdmin(BasePermission):
    """
    Permite el acceso a Vendedores, Jefatura de sala y Administradores
    (lectura del catálogo de productos y categorías).
    """
    def has_permission(self, request, view):
        u = request.user
        return bool(
            u.es_vendedor or u.es_administrador or getattr(u, 'es_jefatura', False)
            or getattr(u, 'es_reponedor', False)
        )

class EsJefaturaOAdmin(BasePermission):
    """Jefatura de sala o Administrador/TI (gestión de planogramas e indicadores)."""
    message = "Esta acción es solo para Jefatura de sala o Administración."

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and (u.es_administrador or getattr(u, 'es_jefatura', False)))
