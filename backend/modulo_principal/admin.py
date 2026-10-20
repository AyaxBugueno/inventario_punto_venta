from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import UsuarioCustom,Producto,Categoria


class CustomUserAdmin(UserAdmin):
    model = UsuarioCustom

    list_display = ['username','email','rut','is_staff','rol']


    fieldsets = UserAdmin.fieldsets + (
        ('Información extra',{'fields':('rut', 'rol')}),
    )

    add_fieldsets = UserAdmin.add_fieldsets + (
        (None,{'fields':('rut','rol')}),
    )

admin.site.register(UsuarioCustom, CustomUserAdmin)
admin.site.register(Producto)

admin.site.register(Categoria)




