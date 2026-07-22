from django.contrib.auth.models import AbstractUser
from django.db import models

from .managers import UserManager
from .roles import UserRole


class User(AbstractUser):
    email = models.EmailField("email address", unique=True)
    role = models.CharField(max_length=32, choices=UserRole.choices)

    objects = UserManager()

    REQUIRED_FIELDS = ["email"]

    class Meta(AbstractUser.Meta):
        constraints = [
            models.CheckConstraint(
                condition=models.Q(role__in=UserRole.values),
                name="accounts_user_role_valid",
            )
        ]

    def __str__(self) -> str:
        return self.get_full_name() or self.username

