from django.contrib.auth.models import UserManager as DjangoUserManager

from .roles import UserRole


class UserManager(DjangoUserManager):
    @staticmethod
    def _validate_email(email: str | None) -> None:
        if not email:
            raise ValueError("An email address is required when creating an Oikos user.")

    @staticmethod
    def _validate_role(role: str | None) -> None:
        if not role:
            raise ValueError("A role is required when creating an Oikos user.")
        if role not in UserRole.values:
            raise ValueError(f"{role!r} is not a valid Oikos user role.")

    def create_user(self, username, email=None, password=None, **extra_fields):
        self._validate_email(email)
        role = extra_fields.get("role")
        self._validate_role(role)
        if role == UserRole.ADMIN:
            raise ValueError(
                "Admin accounts must be created with the seed_admin management command."
            )
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)
        return super().create_user(username, email, password, **extra_fields)

    def create_superuser(self, username, email=None, password=None, **extra_fields):
        self._validate_email(email)
        role = extra_fields.setdefault("role", UserRole.ADMIN)
        if role != UserRole.ADMIN:
            raise ValueError("An Oikos superuser must have the Admin role.")
        return super().create_superuser(username, email, password, **extra_fields)
