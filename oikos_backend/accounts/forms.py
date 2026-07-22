from django.contrib.auth.forms import UserChangeForm
from django.core.exceptions import ValidationError

from .models import User
from .roles import UserRole


class OikosUserChangeForm(UserChangeForm):
    class Meta(UserChangeForm.Meta):
        model = User
        fields = "__all__"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        role_field = self.fields["role"]

        if self.instance.pk and self.instance.role == UserRole.ADMIN:
            role_field.choices = [(UserRole.ADMIN, UserRole.ADMIN.label)]
            role_field.disabled = True
        else:
            role_field.choices = [
                choice for choice in UserRole.choices if choice[0] != UserRole.ADMIN
            ]

    def clean_role(self):
        role = self.cleaned_data["role"]
        if role == UserRole.ADMIN and self.instance.role != UserRole.ADMIN:
            raise ValidationError(
                "Admin accounts can only be created by the seed_admin command."
            )
        return role
