from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .forms import OikosUserChangeForm
from .models import User, UserInvitation


@admin.register(User)
class OikosUserAdmin(UserAdmin):
    form = OikosUserChangeForm
    model = User

    list_display = (
        "username",
        "get_full_name",
        "email",
        "role",
        "is_staff",
        "is_active",
    )
    list_filter = ("role", "is_staff", "is_superuser", "is_active")
    search_fields = ("username", "first_name", "last_name", "email")
    ordering = ("username",)

    fieldsets = UserAdmin.fieldsets + (
        ("Oikos access", {"fields": ("role",)}),
    )

    def has_add_permission(self, request):
        # Normal accounts originate from invitation acceptance, while the initial
        # Admin originates from seed_admin. Django admin is maintenance-only.
        return False


@admin.register(UserInvitation)
class UserInvitationAdmin(admin.ModelAdmin):
    list_display = (
        "email",
        "role",
        "status",
        "invited_by",
        "created_at",
        "expires_at",
    )
    list_filter = ("role", "status")
    search_fields = ("email", "invited_by__username", "invited_by__email")
    ordering = ("-created_at",)
    fields = (
        "email",
        "role",
        "status",
        "invited_by",
        "created_at",
        "expires_at",
        "accepted_at",
    )
    readonly_fields = fields

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
