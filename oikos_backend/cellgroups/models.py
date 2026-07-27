from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone

from accounts.roles import UserRole


class MeetingDay(models.TextChoices):
    MONDAY = "monday", "Monday"
    TUESDAY = "tuesday", "Tuesday"
    WEDNESDAY = "wednesday", "Wednesday"
    THURSDAY = "thursday", "Thursday"
    FRIDAY = "friday", "Friday"
    SATURDAY = "saturday", "Saturday"
    SUNDAY = "sunday", "Sunday"


class CellGroup(models.Model):
    name = models.CharField(max_length=255)
    leader = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="led_cell_groups",
    )
    area_leader = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="supervised_cell_groups",
    )
    meeting_day = models.CharField(max_length=16, choices=MeetingDay.choices)
    meeting_time = models.TimeField()
    location = models.TextField()
    capacity = models.PositiveIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1)],
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("name", "id")
        indexes = [
            models.Index(fields=("area_leader", "name")),
            models.Index(fields=("leader", "name")),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(meeting_day__in=MeetingDay.values),
                name="cellgroup_meeting_day_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(capacity__isnull=True)
                | models.Q(capacity__gte=1),
                name="cellgroup_capacity_positive",
            ),
        ]

    def clean(self):
        super().clean()
        for field_name in ("name", "location"):
            value = getattr(self, field_name)
            if isinstance(value, str):
                setattr(self, field_name, value.strip())

        errors = {}
        if not self.name:
            errors["name"] = "Cell Group name cannot be blank."
        if not self.location:
            errors["location"] = "Cell Group location cannot be blank."

        if (
            self.area_leader_id is not None
            and self.area_leader.role != UserRole.AREA_LEADER
        ):
            errors["area_leader"] = "The supervising user must be an Area Leader."

        if self.leader_id is not None:
            if self.leader.role == UserRole.CELL_LEADER:
                pass
            elif self.leader.role == UserRole.AREA_LEADER:
                if self.area_leader_id != self.leader_id:
                    errors["leader"] = (
                        "An Area Leader may lead only a cell they supervise."
                    )
            else:
                errors["leader"] = (
                    "A Cell Group leader must be a Cell Leader or its supervising "
                    "Area Leader."
                )

        if self.capacity is not None and self.capacity < 1:
            errors["capacity"] = "Capacity must be at least 1."

        if errors:
            raise ValidationError(errors)

    def __str__(self) -> str:
        return self.name


class CellMemberSource(models.TextChoices):
    EXISTING_MEMBER = "existing_member", "Existing Member"
    FIRST_TIMER = "first_timer", "First Timer"


class CellMemberStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    AT_RISK = "at_risk", "At-Risk"
    CRITICAL = "critical", "Critical"
    INACTIVE = "inactive", "Inactive"


class MemberStatusTransitionSource(models.TextChoices):
    ATTENDANCE = "attendance", "Attendance"
    MANUAL = "manual", "Manual"


class CellMember(models.Model):
    name = models.CharField(max_length=255)
    phone = models.CharField(max_length=32, blank=True, default="")
    source = models.CharField(max_length=32, choices=CellMemberSource.choices)
    first_timer = models.OneToOneField(
        "firsttimers.FirstTimer",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="cell_member",
    )
    joined_date = models.DateField(default=timezone.localdate)
    status = models.CharField(
        max_length=16,
        choices=CellMemberStatus.choices,
        default=CellMemberStatus.ACTIVE,
    )
    status_updated_at = models.DateTimeField(default=timezone.now, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("name", "id")
        indexes = [
            models.Index(fields=("status", "name")),
            models.Index(fields=("source", "joined_date")),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(source__in=CellMemberSource.values),
                name="cellmember_source_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=CellMemberStatus.values),
                name="cellmember_status_valid",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(
                        source=CellMemberSource.EXISTING_MEMBER,
                        first_timer__isnull=True,
                    )
                    | models.Q(
                        source=CellMemberSource.FIRST_TIMER,
                        first_timer__isnull=False,
                    )
                ),
                name="cellmember_source_firsttimer_match",
            ),
        ]

    def clean(self):
        super().clean()
        for field_name in ("name", "phone"):
            value = getattr(self, field_name)
            if isinstance(value, str):
                setattr(self, field_name, value.strip())

        errors = {}
        if not self.name:
            errors["name"] = "Member name cannot be blank."
        if (
            self.source == CellMemberSource.FIRST_TIMER
            and self.first_timer_id is None
        ):
            errors["first_timer"] = (
                "A first-timer member must link to a First Timer record."
            )
        if (
            self.source == CellMemberSource.EXISTING_MEMBER
            and self.first_timer_id is not None
        ):
            errors["first_timer"] = (
                "An existing member cannot link to a First Timer record."
            )

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        update_fields = kwargs.get("update_fields")
        status_is_being_saved = update_fields is None or "status" in update_fields

        if self.pk:
            previous = (
                type(self)
                .objects.filter(pk=self.pk)
                .values("status", "status_updated_at")
                .first()
            )
            if (
                previous is not None
                and status_is_being_saved
                and previous["status"] != self.status
            ):
                self.status_updated_at = timezone.now()
                if update_fields is not None:
                    kwargs["update_fields"] = set(update_fields) | {
                        "status_updated_at"
                    }
            elif previous is not None:
                self.status_updated_at = previous["status_updated_at"]
                if (
                    update_fields is not None
                    and "status_updated_at" in update_fields
                ):
                    remaining_fields = set(update_fields) - {"status_updated_at"}
                    if not remaining_fields:
                        return
                    kwargs["update_fields"] = remaining_fields

        return super().save(*args, **kwargs)

    @property
    def current_membership(self):
        return self.memberships.filter(ended_at__isnull=True).first()

    @property
    def current_cell(self):
        membership = self.current_membership
        return membership.cell_group if membership else None

    def __str__(self) -> str:
        return self.name


class MembershipEndReason(models.TextChoices):
    TRANSFERRED = "transferred", "Transferred"
    REMOVED = "removed", "Removed"


class CellMembership(models.Model):
    member = models.ForeignKey(
        CellMember,
        on_delete=models.CASCADE,
        related_name="memberships",
    )
    cell_group = models.ForeignKey(
        CellGroup,
        on_delete=models.PROTECT,
        related_name="memberships",
    )
    started_at = models.DateTimeField(default=timezone.now)
    ended_at = models.DateTimeField(null=True, blank=True)
    ended_reason = models.CharField(
        max_length=16,
        choices=MembershipEndReason.choices,
        blank=True,
        default="",
    )
    ended_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="ended_cell_memberships",
    )
    retained_at = models.DateTimeField(null=True, blank=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("started_at", "id")
        indexes = [
            models.Index(fields=("cell_group", "ended_at")),
            models.Index(fields=("member", "started_at")),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=("member",),
                condition=models.Q(ended_at__isnull=True),
                name="cellmembership_one_current_per_member",
            ),
            models.CheckConstraint(
                condition=models.Q(ended_at__isnull=True)
                | models.Q(ended_at__gte=models.F("started_at")),
                name="cellmembership_end_not_before_start",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(ended_at__isnull=True, ended_reason="")
                    | models.Q(
                        ended_at__isnull=False,
                        ended_reason__in=MembershipEndReason.values,
                    )
                ),
                name="cellmembership_end_reason_match",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}
        if self.ended_at is None and self.ended_reason:
            errors["ended_reason"] = (
                "A current membership cannot have an end reason."
            )
        if self.ended_at is not None:
            if self.ended_at < self.started_at:
                errors["ended_at"] = (
                    "Membership cannot end before it starts."
                )
            if not self.ended_reason:
                errors["ended_reason"] = (
                    "An ended membership must include an end reason."
                )

        if errors:
            raise ValidationError(errors)

    @property
    def is_current(self):
        return self.ended_at is None

    @property
    def retention_started_at(self):
        return self.started_at

    @property
    def is_retained(self):
        return self.retained_at is not None

    def __str__(self) -> str:
        return f"{self.member} — {self.cell_group}"


class AttendanceSubmission(models.Model):
    cell_group = models.ForeignKey(
        CellGroup,
        on_delete=models.PROTECT,
        related_name="attendance_submissions",
    )
    meeting_date = models.DateField()
    meeting_at = models.DateTimeField()
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="submitted_cell_attendance",
    )
    first_submitted_at = models.DateTimeField(auto_now_add=True)
    last_updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="corrected_cell_attendance",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-meeting_date", "-id")
        constraints = [
            models.UniqueConstraint(
                fields=("cell_group", "meeting_date"),
                name="attendance_submission_cell_date_unique",
            ),
        ]
        indexes = [
            models.Index(fields=("first_submitted_at",)),
        ]

    @property
    def correction_deadline(self):
        return self.first_submitted_at + timedelta(days=7)

    def clean(self):
        super().clean()
        if (
            self.meeting_at
            and timezone.localtime(self.meeting_at).date() != self.meeting_date
        ):
            raise ValidationError(
                {"meeting_at": "Meeting time must fall on the meeting date."}
            )

    def __str__(self) -> str:
        return f"{self.cell_group} — {self.meeting_date}"


class AttendanceRecord(models.Model):
    submission = models.ForeignKey(
        AttendanceSubmission,
        on_delete=models.CASCADE,
        related_name="records",
    )
    membership = models.ForeignKey(
        CellMembership,
        on_delete=models.PROTECT,
        related_name="attendance_records",
    )
    present = models.BooleanField()
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="recorded_cell_attendance",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("membership__member__name", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("submission", "membership"),
                name="attendance_record_submission_membership_unique",
            ),
        ]
        indexes = [
            models.Index(fields=("membership", "created_at")),
            models.Index(fields=("present", "created_at")),
        ]

    def clean(self):
        super().clean()
        if (
            self.submission_id
            and self.membership_id
            and self.submission.cell_group_id != self.membership.cell_group_id
        ):
            raise ValidationError(
                {
                    "membership": (
                        "Attendance membership must belong to the submitted "
                        "Cell Group."
                    )
                }
            )

    @property
    def member(self):
        return self.membership.member

    def __str__(self) -> str:
        state = "Present" if self.present else "Absent"
        return f"{self.member} — {self.submission.meeting_date}: {state}"


class MemberStatusTransition(models.Model):
    member = models.ForeignKey(
        CellMember,
        on_delete=models.CASCADE,
        related_name="status_transitions",
    )
    old_status = models.CharField(
        max_length=16,
        choices=CellMemberStatus.choices,
    )
    new_status = models.CharField(
        max_length=16,
        choices=CellMemberStatus.choices,
    )
    source = models.CharField(
        max_length=16,
        choices=MemberStatusTransitionSource.choices,
    )
    attendance_submission = models.ForeignKey(
        AttendanceSubmission,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="status_transitions",
    )
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="member_status_changes",
    )
    changed_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ("changed_at", "id")
        constraints = [
            models.CheckConstraint(
                condition=models.Q(old_status__in=CellMemberStatus.values),
                name="member_transition_old_status_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(new_status__in=CellMemberStatus.values),
                name="member_transition_new_status_valid",
            ),
            models.CheckConstraint(
                condition=~models.Q(old_status=models.F("new_status")),
                name="member_transition_status_changes",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(
                        source=MemberStatusTransitionSource.ATTENDANCE,
                        attendance_submission__isnull=False,
                        changed_by__isnull=True,
                    )
                    | models.Q(
                        source=MemberStatusTransitionSource.MANUAL,
                        attendance_submission__isnull=True,
                        changed_by__isnull=False,
                    )
                ),
                name="member_transition_source_context_match",
            ),
        ]
        indexes = [
            models.Index(fields=("member", "changed_at")),
            models.Index(fields=("new_status", "changed_at")),
        ]

    def clean(self):
        super().clean()
        errors = {}
        if self.old_status == self.new_status:
            errors["new_status"] = "A transition must change the member status."
        if self.source == MemberStatusTransitionSource.ATTENDANCE:
            if self.attendance_submission_id is None or self.changed_by_id is not None:
                errors["source"] = (
                    "Attendance transitions require a submission and no manual actor."
                )
        elif self.source == MemberStatusTransitionSource.MANUAL:
            if self.attendance_submission_id is not None or self.changed_by_id is None:
                errors["source"] = (
                    "Manual transitions require an actor and no attendance submission."
                )
        if errors:
            raise ValidationError(errors)

    def __str__(self) -> str:
        return (
            f"{self.member}: {self.get_old_status_display()} → "
            f"{self.get_new_status_display()}"
        )


class CareCheckIn(models.Model):
    membership = models.ForeignKey(
        CellMembership,
        on_delete=models.PROTECT,
        related_name="care_check_ins",
    )
    checked_in_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_care_check_ins",
    )
    check_in_date = models.DateField(default=timezone.localdate)
    notes = models.TextField()
    member_status_at_time = models.CharField(
        max_length=16,
        choices=CellMemberStatus.choices,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="deleted_care_check_ins",
    )

    class Meta:
        ordering = ("check_in_date", "created_at", "id")
        constraints = [
            models.CheckConstraint(
                condition=models.Q(
                    member_status_at_time__in=CellMemberStatus.values
                ),
                name="care_checkin_status_valid",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(deleted_at__isnull=True, deleted_by__isnull=True)
                    | models.Q(
                        deleted_at__isnull=False,
                        deleted_by__isnull=False,
                    )
                ),
                name="care_checkin_deletion_context_match",
            ),
        ]
        indexes = [
            models.Index(fields=("membership", "check_in_date")),
            models.Index(fields=("deleted_at", "check_in_date")),
        ]

    def clean(self):
        super().clean()
        if isinstance(self.notes, str):
            self.notes = self.notes.strip()
        errors = {}
        if not self.notes:
            errors["notes"] = "Check-in notes cannot be blank."
        if self.check_in_date and self.check_in_date > timezone.localdate():
            errors["check_in_date"] = "Check-in date cannot be in the future."
        if self.membership_id and self.check_in_date:
            membership_start_date = timezone.localtime(
                self.membership.started_at
            ).date()
            if self.check_in_date < membership_start_date:
                errors["check_in_date"] = (
                    "Check-in date cannot be before this Cell Membership began."
                )
            if self.membership.ended_at is not None:
                membership_end_date = timezone.localtime(
                    self.membership.ended_at
                ).date()
                if self.check_in_date > membership_end_date:
                    errors["check_in_date"] = (
                        "Check-in date cannot be after this Cell Membership ended."
                    )
        if (self.deleted_at is None) != (self.deleted_by_id is None):
            errors["deleted_at"] = (
                "Deletion time and deleting Admin must be recorded together."
            )
        if errors:
            raise ValidationError(errors)

    @property
    def member(self):
        return self.membership.member

    @property
    def is_deleted(self):
        return self.deleted_at is not None

    def __str__(self) -> str:
        return f"{self.member} — {self.check_in_date}"


class NotificationType(models.TextChoices):
    STATUS_AT_RISK = "status_at_risk", "Status At-Risk"
    STATUS_CRITICAL = "status_critical", "Status Critical"


class Notification(models.Model):
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="notifications",
    )
    cell_member = models.ForeignKey(
        CellMember,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    cell_group = models.ForeignKey(
        CellGroup,
        on_delete=models.PROTECT,
        related_name="notifications",
    )
    status_transition = models.ForeignKey(
        MemberStatusTransition,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    notification_type = models.CharField(
        max_length=32,
        choices=NotificationType.choices,
    )
    message = models.TextField()
    is_read = models.BooleanField(default=False)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at", "-id")
        constraints = [
            models.UniqueConstraint(
                fields=("recipient", "status_transition"),
                name="notification_recipient_transition_unique",
            ),
            models.CheckConstraint(
                condition=models.Q(notification_type__in=NotificationType.values),
                name="notification_type_valid",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(is_read=False, read_at__isnull=True)
                    | models.Q(is_read=True, read_at__isnull=False)
                ),
                name="notification_read_context_match",
            ),
        ]
        indexes = [
            models.Index(fields=("recipient", "is_read", "-created_at")),
            models.Index(fields=("cell_member", "-created_at")),
        ]

    def clean(self):
        super().clean()
        if isinstance(self.message, str):
            self.message = self.message.strip()
        errors = {}
        if not self.message:
            errors["message"] = "Notification message cannot be blank."
        if self.status_transition_id:
            transition = self.status_transition
            expected_type = {
                CellMemberStatus.AT_RISK: NotificationType.STATUS_AT_RISK,
                CellMemberStatus.CRITICAL: NotificationType.STATUS_CRITICAL,
            }.get(transition.new_status)
            if expected_type is None:
                errors["status_transition"] = (
                    "Notifications require an At-Risk or Critical transition."
                )
            elif self.notification_type != expected_type:
                errors["notification_type"] = (
                    "Notification type must match the transition's new status."
                )
            if self.cell_member_id != transition.member_id:
                errors["cell_member"] = (
                    "Notification member must match the status transition."
                )
        if self.is_read != (self.read_at is not None):
            errors["read_at"] = (
                "Read notifications require a read timestamp and unread "
                "notifications cannot have one."
            )
        if errors:
            raise ValidationError(errors)

    def __str__(self) -> str:
        return f"{self.recipient}: {self.get_notification_type_display()}"


class NotificationEmailStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    SENT = "sent", "Sent"
    FAILED = "failed", "Failed"


class NotificationEmail(models.Model):
    notification = models.OneToOneField(
        Notification,
        on_delete=models.CASCADE,
        related_name="email_outbox",
    )
    recipient_email = models.EmailField()
    status = models.CharField(
        max_length=16,
        choices=NotificationEmailStatus.choices,
        default=NotificationEmailStatus.PENDING,
    )
    attempt_count = models.PositiveIntegerField(default=0)
    last_error = models.TextField(blank=True, default="")
    last_attempted_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("created_at", "id")
        constraints = [
            models.CheckConstraint(
                condition=models.Q(status__in=NotificationEmailStatus.values),
                name="notification_email_status_valid",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(
                        status=NotificationEmailStatus.SENT,
                        sent_at__isnull=False,
                    )
                    | ~models.Q(status=NotificationEmailStatus.SENT)
                ),
                name="notification_email_sent_timestamp",
            ),
        ]
        indexes = [
            models.Index(fields=("status", "created_at")),
        ]

    def __str__(self) -> str:
        return f"{self.recipient_email}: {self.get_status_display()}"


class AssignmentEmailStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    SENT = "sent", "Sent"
    FAILED = "failed", "Failed"


class AssignmentEmail(models.Model):
    membership = models.ForeignKey(
        CellMembership,
        on_delete=models.PROTECT,
        related_name="assignment_emails",
    )
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="cell_assignment_emails",
    )
    recipient_email = models.EmailField()
    status = models.CharField(
        max_length=16,
        choices=AssignmentEmailStatus.choices,
        default=AssignmentEmailStatus.PENDING,
    )
    attempt_count = models.PositiveIntegerField(default=0)
    last_error = models.TextField(blank=True, default="")
    last_attempted_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("created_at", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("membership", "recipient"),
                name="assignment_email_membership_recipient_unique",
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=AssignmentEmailStatus.values),
                name="assignment_email_status_valid",
            ),
        ]
        indexes = [
            models.Index(fields=("status", "created_at")),
        ]

    def __str__(self) -> str:
        return f"{self.recipient_email}: {self.get_status_display()}"
