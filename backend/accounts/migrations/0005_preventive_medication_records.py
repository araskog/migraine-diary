import django.db.models.deletion
from django.db import migrations, models


def copy_legacy_preventive(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    PreventiveMedication = apps.get_model("accounts", "PreventiveMedication")
    for user in User.objects.exclude(preventive_medication_name=""):
        PreventiveMedication.objects.create(
            user_id=user.pk,
            name=user.preventive_medication_name,
            started_on=user.preventive_medication_started_on,
        )


class Migration(migrations.Migration):
    dependencies = [("accounts", "0004_user_tracking_preferences")]

    operations = [
        migrations.CreateModel(
            name="PreventiveMedication",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("name", models.CharField(max_length=200)),
                ("started_on", models.DateField(blank=True, null=True)),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="preventive_medications",
                        to="accounts.user",
                    ),
                ),
            ],
            options={"ordering": ["id"]},
        ),
        migrations.RunPython(copy_legacy_preventive, migrations.RunPython.noop),
        migrations.RemoveField(
            model_name="user",
            name="preventive_medication_name",
        ),
        migrations.RemoveField(
            model_name="user",
            name="preventive_medication_started_on",
        ),
    ]
