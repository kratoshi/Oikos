import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class IntakeSource(models.TextChoices):
    PUBLIC_USHER = "public_usher", "Public Usher"
    AUTHENTICATED_STAFF = "authenticated_staff", "Authenticated Staff"


class FirstTimer(models.Model):
    reference = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    name = models.CharField(max_length=255)
    phone = models.CharField(max_length=32)
    email = models.EmailField(blank=True, default="")
    address = models.TextField(blank=True, default="")
    service_date = models.DateField()
    how_heard = models.CharField(max_length=255, blank=True, default="")
    invited_by = models.CharField(max_length=255, blank=True, default="")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_first_timers",
    )
    intake_source = models.CharField(max_length=32, choices=IntakeSource.choices)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at",)
        indexes = [
            models.Index(fields=("service_date",)),
            models.Index(fields=("created_at",)),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(intake_source__in=IntakeSource.values),
                name="firsttimer_intake_source_valid",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(created_by__isnull=True)
                    | models.Q(intake_source=IntakeSource.AUTHENTICATED_STAFF)
                ),
                name="firsttimer_creator_source_match",
            ),
        ]

    def clean(self):
        super().clean()
        for field_name in (
            "name",
            "phone",
            "email",
            "address",
            "how_heard",
            "invited_by",
        ):
            value = getattr(self, field_name)
            if isinstance(value, str):
                setattr(self, field_name, value.strip())

        errors = {}
        if not self.name:
            errors["name"] = "Name cannot be blank."
        if not self.phone:
            errors["phone"] = "Phone cannot be blank."

        if (
            self.created_by_id is not None
            and self.intake_source != IntakeSource.AUTHENTICATED_STAFF
        ):
            errors["intake_source"] = (
                "A submission with a creator must use the authenticated staff "
                "intake source."
            )

        if errors:
            raise ValidationError(errors)

    def __str__(self) -> str:
        return f"{self.name} ({self.reference})"
