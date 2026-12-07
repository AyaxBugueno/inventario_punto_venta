from django.db import models
from django.contrib.auth.models import AbstractUser



#Modelo de usuario aprovechando las cualidades del usuario de DJANGO
class UsuarioCustom(AbstractUser):

    class Roles(models.TextChoices):
        ADMIN = 'ADMIN', 'Administrador / TI'
        JEFATURA = 'JEFATURA', 'Jefatura de sala'
        REPONEDOR = 'REPONEDOR', 'Personal de reposición'
        VENDEDOR = 'VENDEDOR', 'Vendedor (legado)'
       
    rut = models.CharField(max_length=10,blank=True,null=True)
    rol = models.CharField(max_length=20, choices=Roles.choices, default=Roles.VENDEDOR)
    

    def __str__(self):
        return f"{self.username}({self.get_full_name()})"
    
    @property
    def es_administrador(self):
        return self.rol == self.Roles.ADMIN

    @property
    def es_jefatura(self):
        return self.rol == self.Roles.JEFATURA

    @property
    def es_reponedor(self):
        return self.rol in (self.Roles.REPONEDOR, self.Roles.VENDEDOR)

    @property
    def es_vendedor(self):
        return self.rol == self.Roles.VENDEDOR