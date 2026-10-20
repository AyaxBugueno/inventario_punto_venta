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
    Permite el acceso a Vendedores y Administradores.
    """
    def has_permission(self, request, view):
        return bool(  
            request.user.es_vendedor or request.user.es_administrador
        )