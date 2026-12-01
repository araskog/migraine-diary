from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0003_user_is_demo")]

    operations = [
        migrations.AddField(
            model_name="user",
            name="menstruation_tracking_enabled",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="user",
            name="preventive_medication_name",
            field=models.CharField(blank=True, max_length=200),
        ),
        migrations.AddField(
            model_name="user",
            name="preventive_medication_started_on",
            field=models.DateField(blank=True, null=True),
        ),
    ]
