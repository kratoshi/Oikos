from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management import get_commands
from django.core.management.base import CommandError
from django.test import TestCase

from accounts.roles import UserRole


class SeedAdminCommandTests(TestCase):
    arguments = {
        "username": "initial-admin",
        "email": "initial-admin@example.com",
        "password": "InitialPass123!",
    }

    def setUp(self):
        self.User = get_user_model()

    def test_command_creates_the_initial_admin(self):
        output = StringIO()

        call_command("seed_admin", stdout=output, **self.arguments)

        user = self.User.objects.get(username="initial-admin")
        self.assertEqual(user.email, "initial-admin@example.com")
        self.assertEqual(user.role, UserRole.ADMIN)
        self.assertTrue(user.is_staff)
        self.assertTrue(user.is_superuser)
        self.assertTrue(user.check_password("InitialPass123!"))
        self.assertIn("Created initial Oikos Admin", output.getvalue())

    def test_command_is_idempotent_and_does_not_reset_the_password(self):
        call_command("seed_admin", stdout=StringIO(), **self.arguments)

        user = self.User.objects.get(username="initial-admin")
        original_password_hash = user.password
        changed_arguments = {
            **self.arguments,
            "password": "DifferentPass123!",
        }

        output = StringIO()
        call_command("seed_admin", stdout=output, **changed_arguments)

        user.refresh_from_db()
        self.assertEqual(self.User.objects.filter(username="initial-admin").count(), 1)
        self.assertEqual(user.password, original_password_hash)
        self.assertTrue(user.check_password("InitialPass123!"))
        self.assertIn("already exists; no changes made", output.getvalue())

    def test_command_requires_all_credential_arguments(self):
        with self.assertRaisesMessage(CommandError, "arguments are required"):
            call_command("seed_admin")

    def test_command_rejects_a_conflicting_non_admin_user(self):
        self.User.objects.create_user(
            username="initial-admin",
            email="ordinary-user@example.com",
            password="ValidPass123!",
            role=UserRole.CELL_LEADER,
        )

        with self.assertRaisesMessage(CommandError, "conflicts"):
            call_command("seed_admin", **self.arguments)

    def test_command_rejects_same_admin_username_with_a_different_email(self):
        self.User.objects.create_superuser(
            username="initial-admin",
            email="different-admin@example.com",
            password="ValidPass123!",
        )

        with self.assertRaisesMessage(CommandError, "conflicts"):
            call_command("seed_admin", **self.arguments)

    def test_command_rejects_an_email_already_used_by_another_user(self):
        self.User.objects.create_user(
            username="ordinary-user",
            email="initial-admin@example.com",
            password="ValidPass123!",
            role=UserRole.CELL_LEADER,
        )

        with self.assertRaisesMessage(CommandError, "is already in use"):
            call_command("seed_admin", **self.arguments)

    def test_command_rejects_a_second_admin_with_different_credentials(self):
        self.User.objects.create_superuser(
            username="existing-admin",
            email="existing-admin@example.com",
            password="ValidPass123!",
        )

        with self.assertRaisesMessage(CommandError, "already exists"):
            call_command("seed_admin", **self.arguments)

    def test_builtin_createsuperuser_command_is_disabled(self):
        self.assertEqual(get_commands()["createsuperuser"], "accounts")

        with self.assertRaisesMessage(CommandError, "Use seed_admin"):
            call_command(
                "createsuperuser",
                username="another-admin",
                email="another-admin@example.com",
                interactive=False,
            )

        self.assertFalse(self.User.objects.filter(username="another-admin").exists())
