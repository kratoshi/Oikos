from django.contrib import admin

from .models import (
    AssignmentEmail,
    AttendanceRecord,
    AttendanceSubmission,
    CareCheckIn,
    CellGroup,
    CellMember,
    CellMembership,
    MemberStatusTransition,
    Notification,
    NotificationEmail,
)


class ReadOnlyAuditAdminMixin:
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(CellGroup)
class CellGroupAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "leader",
        "area_leader",
        "meeting_day",
        "meeting_time",
        "capacity",
    )
    list_filter = ("meeting_day",)
    search_fields = (
        "name",
        "location",
        "leader__username",
        "area_leader__username",
    )
    autocomplete_fields = ("leader", "area_leader")


@admin.register(CellMember)
class CellMemberAdmin(ReadOnlyAuditAdminMixin, admin.ModelAdmin):
    list_display = (
        "name",
        "source",
        "status",
        "current_cell_name",
        "joined_date",
    )
    list_filter = ("source", "status")
    search_fields = ("name", "phone", "first_timer__name")
    readonly_fields = ("status_updated_at", "created_at", "updated_at")

    @admin.display(description="Current cell")
    def current_cell_name(self, obj):
        return obj.current_cell


@admin.register(CellMembership)
class CellMembershipAdmin(ReadOnlyAuditAdminMixin, admin.ModelAdmin):
    list_display = (
        "member",
        "cell_group",
        "started_at",
        "ended_at",
        "ended_reason",
        "retained_at",
    )
    list_filter = ("ended_reason", "cell_group")
    search_fields = ("member__name", "member__phone", "cell_group__name")
    autocomplete_fields = ("member", "cell_group", "ended_by")
    readonly_fields = ("retained_at", "created_at")


@admin.register(AttendanceSubmission)
class AttendanceSubmissionAdmin(ReadOnlyAuditAdminMixin, admin.ModelAdmin):
    list_display = (
        "cell_group",
        "meeting_date",
        "submitted_by",
        "first_submitted_at",
        "last_updated_by",
        "updated_at",
    )
    list_filter = ("meeting_date", "cell_group")
    search_fields = (
        "cell_group__name",
        "submitted_by__username",
        "last_updated_by__username",
    )
    autocomplete_fields = ("cell_group", "submitted_by", "last_updated_by")
    readonly_fields = ("first_submitted_at", "updated_at")


@admin.register(AttendanceRecord)
class AttendanceRecordAdmin(ReadOnlyAuditAdminMixin, admin.ModelAdmin):
    list_display = (
        "member_name",
        "cell_group_name",
        "meeting_date",
        "present",
        "recorded_by",
        "updated_at",
    )
    list_filter = (
        "present",
        "submission__meeting_date",
        "submission__cell_group",
    )
    search_fields = (
        "membership__member__name",
        "membership__member__phone",
        "submission__cell_group__name",
        "recorded_by__username",
    )
    autocomplete_fields = ("submission", "membership", "recorded_by")
    readonly_fields = ("created_at", "updated_at")

    @admin.display(description="Member", ordering="membership__member__name")
    def member_name(self, obj):
        return obj.membership.member

    @admin.display(description="Cell Group", ordering="submission__cell_group")
    def cell_group_name(self, obj):
        return obj.submission.cell_group

    @admin.display(description="Meeting date", ordering="submission__meeting_date")
    def meeting_date(self, obj):
        return obj.submission.meeting_date


@admin.register(MemberStatusTransition)
class MemberStatusTransitionAdmin(admin.ModelAdmin):
    list_display = (
        "member",
        "old_status",
        "new_status",
        "source",
        "changed_by",
        "changed_at",
    )
    list_filter = ("source", "old_status", "new_status", "changed_at")
    search_fields = (
        "member__name",
        "member__phone",
        "changed_by__username",
        "attendance_submission__cell_group__name",
    )
    readonly_fields = (
        "member",
        "old_status",
        "new_status",
        "source",
        "attendance_submission",
        "changed_by",
        "changed_at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(CareCheckIn)
class CareCheckInAdmin(admin.ModelAdmin):
    list_display = (
        "member_name",
        "cell_group_name",
        "check_in_date",
        "member_status_at_time",
        "checked_in_by",
        "deleted_at",
    )
    list_filter = (
        "member_status_at_time",
        "check_in_date",
        "membership__cell_group",
        "deleted_at",
    )
    search_fields = (
        "membership__member__name",
        "membership__member__phone",
        "membership__cell_group__name",
        "checked_in_by__username",
        "notes",
    )
    autocomplete_fields = ("membership", "checked_in_by", "deleted_by")
    readonly_fields = (
        "member_status_at_time",
        "created_at",
        "updated_at",
        "deleted_at",
        "deleted_by",
    )

    @admin.display(description="Member", ordering="membership__member__name")
    def member_name(self, obj):
        return obj.membership.member

    @admin.display(
        description="Cell Group",
        ordering="membership__cell_group__name",
    )
    def cell_group_name(self, obj):
        return obj.membership.cell_group

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = (
        "recipient",
        "cell_member",
        "cell_group",
        "notification_type",
        "is_read",
        "created_at",
    )
    list_filter = ("notification_type", "is_read", "created_at")
    search_fields = (
        "recipient__username",
        "recipient__email",
        "cell_member__name",
        "cell_group__name",
        "message",
    )
    readonly_fields = (
        "recipient",
        "cell_member",
        "cell_group",
        "status_transition",
        "notification_type",
        "message",
        "is_read",
        "read_at",
        "created_at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(NotificationEmail)
class NotificationEmailAdmin(admin.ModelAdmin):
    list_display = (
        "recipient_email",
        "notification",
        "status",
        "attempt_count",
        "last_attempted_at",
        "sent_at",
    )
    list_filter = ("status", "created_at")
    search_fields = (
        "recipient_email",
        "notification__recipient__username",
        "notification__cell_member__name",
        "notification__cell_group__name",
    )
    readonly_fields = (
        "notification",
        "recipient_email",
        "status",
        "attempt_count",
        "last_error",
        "last_attempted_at",
        "sent_at",
        "created_at",
        "updated_at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(AssignmentEmail)
class AssignmentEmailAdmin(admin.ModelAdmin):
    list_display = (
        "recipient_email",
        "membership",
        "status",
        "attempt_count",
        "last_attempted_at",
        "sent_at",
    )
    list_filter = ("status",)
    search_fields = (
        "recipient_email",
        "recipient__username",
        "membership__member__name",
        "membership__cell_group__name",
    )
    readonly_fields = (
        "membership",
        "recipient",
        "recipient_email",
        "status",
        "attempt_count",
        "last_error",
        "last_attempted_at",
        "sent_at",
        "created_at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
