from django.contrib.auth.management.commands.createsuperuser import (
    Command as DjangoCreateSuperuserCommand,
)
from django.core.management.base import CommandError


class Command(DjangoCreateSuperuserCommand):
    help = "Disabled for Oikos; use seed_admin with explicit credentials instead."

    def handle(self, *args, **options):
        raise CommandError(
            "The createsuperuser command is disabled for Oikos. "
            "Use seed_admin --username <username> --email <email> "
            "--password <password>."
        )
