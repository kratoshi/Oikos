import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("cellgroups", "0001_initial"),
    ]

    operations = [
        migrations.AlterField(
            model_name="cellgroup",
            name="leader",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.PROTECT,
                related_name="led_cell_groups",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
    ]
