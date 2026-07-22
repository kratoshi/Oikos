from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .forms import OikosUserChangeForm, OikosUserCreationForm
from .models import User


@admin.register(User)
class OikosUserAdmin(UserAdmin):
    add_form = OikosUserCreationForm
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
    add_fieldsets = UserAdmin.add_fieldsets + (
        (
            "Profile and Oikos access",
            {
                "classes": ("wide",),
                "fields": ("first_name", "last_name", "email", "role"),
            },
        ),
    )

