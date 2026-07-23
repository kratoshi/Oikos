from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone


class FollowUpStage(models.TextChoices):
    NEW = "new", "New"
    CONTACTED = "contacted", "Contacted"
    VISITED_CALLED = "visited_called", "Visited/Called"
    ASSIGNED = "assigned", "Assigned"
    INTEGRATED = "integrated", "Integrated"
    INACTIVE = "inactive", "Inactive/Lost"


class FollowUpRecord(models.Model):
    first_timer = models.OneToOneField(
        "firsttimers.FirstTimer",
        on_delete=models.CASCADE,
        related_name="follow_up",
    )
    stage = models.CharField(
        max_length=32,
        choices=FollowUpStage.choices,
        default=FollowUpStage.NEW,
    )
    stage_changed_at = models.DateTimeField(default=timezone.now, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at",)
        indexes = [
            models.Index(fields=("stage", "stage_changed_at")),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(stage__in=FollowUpStage.values),
                name="followup_stage_valid",
            ),
        ]

    def save(self, *args, **kwargs):
        update_fields = kwargs.get("update_fields")
        stage_is_being_saved = update_fields is None or "stage" in update_fields

        if self.pk:
            previous = (
                type(self)
                .objects.filter(pk=self.pk)
                .values("stage", "stage_changed_at")
                .first()
            )
            if (
                previous is not None
                and stage_is_being_saved
                and previous["stage"] != self.stage
            ):
                self.stage_changed_at = timezone.now()
                if update_fields is not None:
                    kwargs["update_fields"] = set(update_fields) | {
                        "stage_changed_at"
                    }
            elif previous is not None:
                self.stage_changed_at = previous["stage_changed_at"]
                if (
                    update_fields is not None
                    and "stage_changed_at" in update_fields
                ):
                    remaining_fields = set(update_fields) - {"stage_changed_at"}
                    if not remaining_fields:
                        return
                    kwargs["update_fields"] = remaining_fields

        return super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.first_timer.name}: {self.get_stage_display()}"


class FollowUpNote(models.Model):
    follow_up = models.ForeignKey(
        FollowUpRecord,
        on_delete=models.CASCADE,
        related_name="notes",
    )
    body = models.TextField()
    authored_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="follow_up_notes",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("created_at", "id")
        indexes = [
            models.Index(fields=("follow_up", "created_at")),
        ]

    def clean(self):
        super().clean()
        if isinstance(self.body, str):
            self.body = self.body.strip()
        if not self.body:
            raise ValidationError({"body": "Note cannot be blank."})

    def __str__(self) -> str:
        return f"Note on {self.follow_up_id} by {self.authored_by}"
