from django.db import models
from django.contrib.auth.models import AbstractUser



#Modelo de usuario aprovechando las cualidades del usuario de DJANGO
class UsuarioCustom(AbstractUser):

    class Roles(models.TextChoices):
        ADMIN = 'ADMIN', 'Administrador'
        VENDEDOR = 'VENDEDOR', 'Vendedor'
       
    rut = models.CharField(max_length=10,blank=True,null=True)
    rol = models.CharField(max_length=20, choices=Roles.choices, default=Roles.VENDEDOR)
    

    def __str__(self):
        return f"{self.username}({self.get_full_name()})"
    
    @property
    def es_administrador(self):
        return self.rol == self.Roles.ADMIN

    @property
    def es_vendedor(self):
        return self.rol == self.Roles.VENDEDOR