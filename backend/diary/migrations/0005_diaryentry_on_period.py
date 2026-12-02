from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("diary", "0004_phase_a_symptoms_note"),
    ]

    operations = [
        migrations.AddField(
            model_name="diaryentry",
            name="on_period",
            field=models.BooleanField(blank=True, null=True),
        ),
    ]
