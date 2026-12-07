from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('modulo_principal', '0003_usuariocustom_rol'),
    ]

    operations = [
        migrations.AlterField(
            model_name='usuariocustom',
            name='rol',
            field=models.CharField(
                choices=[
                    ('ADMIN', 'Administrador / TI'),
                    ('JEFATURA', 'Jefatura de sala'),
                    ('REPONEDOR', 'Personal de reposición'),
                    ('VENDEDOR', 'Vendedor (legado)'),
                ],
                default='VENDEDOR', max_length=20,
            ),
        ),
    ]
