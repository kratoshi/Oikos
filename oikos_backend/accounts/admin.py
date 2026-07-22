from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .forms import OikosUserChangeForm
from .models import User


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
