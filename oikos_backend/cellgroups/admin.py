from django.contrib import admin

from .models import AssignmentEmail, CellGroup, CellMember, CellMembership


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
class CellMemberAdmin(admin.ModelAdmin):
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
class CellMembershipAdmin(admin.ModelAdmin):
    list_display = (
        "member",
        "cell_group",
        "started_at",
        "ended_at",
        "ended_reason",
    )
    list_filter = ("ended_reason", "cell_group")
    search_fields = ("member__name", "member__phone", "cell_group__name")
    autocomplete_fields = ("member", "cell_group", "ended_by")
    readonly_fields = ("created_at",)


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
