from django.db import migrations, models


def niveles_bajos_frontales(apps, schema_editor):
    """Valor inicial razonable: el nivel superior (sin repisa encima) se ve completo;
    los niveles de abajo, solo el frente. La jefatura puede ajustarlo en el editor."""
    PlanogramaSlot = apps.get_model('gondolas', 'PlanogramaSlot')
    PlanogramaSlot.objects.filter(nivel__gt=1).update(visibilidad='FRONTAL')


class Migration(migrations.Migration):

    dependencies = [
        ('gondolas', '0004_resultado_origen_sin_stock'),
    ]

    operations = [
        migrations.AddField(
            model_name='planogramaslot',
            name='visibilidad',
            field=models.CharField(choices=[('COMPLETA', 'Profundidad completa'), ('FRONTAL', 'Solo el frente')], default='COMPLETA', max_length=10),
        ),
        migrations.AlterField(
            model_name='alertavisual',
            name='resultado',
            field=models.CharField(blank=True, choices=[('CORREGIDO', 'Corregida en góndola'), ('FRENTEADO', 'Producto traído al frente (no faltaba producto)'), ('AUTO', 'Cerrada sola por la cámara'), ('FALSO_POSITIVO', 'Falso positivo'), ('FALSO_NEGATIVO', 'Falso negativo (reportado por una persona)'), ('SIN_STOCK', 'Sin stock en bodega')], default='', max_length=20),
        ),
        migrations.RunPython(niveles_bajos_frontales, migrations.RunPython.noop),
    ]
