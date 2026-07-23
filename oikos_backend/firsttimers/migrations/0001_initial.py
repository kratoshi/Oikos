import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="FirstTimer",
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
                (
                    "reference",
                    models.UUIDField(default=uuid.uuid4, editable=False, unique=True),
                ),
                ("name", models.CharField(max_length=255)),
                ("phone", models.CharField(max_length=32)),
                (
                    "email",
                    models.EmailField(blank=True, default="", max_length=254),
                ),
                ("address", models.TextField(blank=True, default="")),
                ("service_date", models.DateField()),
                (
                    "how_heard",
                    models.CharField(blank=True, default="", max_length=255),
                ),
                (
                    "invited_by",
                    models.CharField(blank=True, default="", max_length=255),
                ),
                (
                    "intake_source",
                    models.CharField(
                        choices=[
                            ("public_usher", "Public Usher"),
                            ("authenticated_staff", "Authenticated Staff"),
                        ],
                        max_length=32,
                    ),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "created_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="created_first_timers",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                "ordering": ("-created_at",),
                "indexes": [
                    models.Index(
                        fields=["service_date"],
                        name="firsttimers_service_48cf9a_idx",
                    ),
                    models.Index(
                        fields=["created_at"],
                        name="firsttimers_created_fb71dc_idx",
                    ),
                ],
                "constraints": [
                    models.CheckConstraint(
                        condition=models.Q(
                            ("intake_source__in", ["public_usher", "authenticated_staff"])
                        ),
                        name="firsttimer_intake_source_valid",
                    ),
                    models.CheckConstraint(
                        condition=models.Q(
                            ("created_by__isnull", True),
                            ("intake_source", "authenticated_staff"),
                            _connector="OR",
                        ),
                        name="firsttimer_creator_source_match",
                    ),
                ],
            },
        ),
    ]
