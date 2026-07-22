import os

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from accounts.roles import UserRole


class Command(BaseCommand):
    help = "Create the initial Oikos administrator from environment variables."

    def add_arguments(self, parser):
        parser.add_argument("--username", help="Overrides OIKOS_ADMIN_USERNAME.")
        parser.add_argument("--email", help="Overrides OIKOS_ADMIN_EMAIL.")

    def handle(self, *args, **options):
        username = options["username"] or os.environ.get("OIKOS_ADMIN_USERNAME")
        email = options["email"] or os.environ.get("OIKOS_ADMIN_EMAIL")
        password = os.environ.get("OIKOS_ADMIN_PASSWORD")

        missing = [
            name
            for name, value in (
                ("OIKOS_ADMIN_USERNAME", username),
                ("OIKOS_ADMIN_EMAIL", email),
                ("OIKOS_ADMIN_PASSWORD", password),
            )
            if not value
        ]
        if missing:
            raise CommandError(
                "Missing required initial Admin configuration: " + ", ".join(missing)
            )

        User = get_user_model()
        existing = User.objects.filter(username=username).first()
        if existing:
            if not (
                existing.role == UserRole.ADMIN
                and existing.is_staff
                and existing.is_superuser
                and existing.email.casefold() == email.casefold()
            ):
                raise CommandError(
                    f"User {username!r} conflicts with the configured Oikos Admin."
                )
            self.stdout.write(
                self.style.WARNING(
                    f"Initial Oikos Admin {username!r} already exists; no changes made."
                )
            )
            return

        if User.objects.filter(email__iexact=email).exists():
            raise CommandError(f"Email address {email!r} is already in use.")

        if User.objects.filter(role=UserRole.ADMIN).exists():
            raise CommandError(
                "An Oikos Admin already exists with different configured credentials."
            )

        User.objects.create_superuser(
            username=username,
            email=email,
            password=password,
        )
        self.stdout.write(
            self.style.SUCCESS(f"Created initial Oikos Admin {username!r}.")
        )
