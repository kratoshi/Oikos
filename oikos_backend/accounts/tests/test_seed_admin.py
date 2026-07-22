from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from accounts.roles import UserRole


class SeedAdminCommandTests(TestCase):
    environment = {
        "OIKOS_ADMIN_USERNAME": "initial-admin",
        "OIKOS_ADMIN_EMAIL": "initial-admin@example.com",
        "OIKOS_ADMIN_PASSWORD": "InitialPass123!",
    }

    def setUp(self):
        self.User = get_user_model()

    def test_command_creates_the_initial_admin(self):
        output = StringIO()

        with patch.dict("os.environ", self.environment):
            call_command("seed_admin", stdout=output)

        user = self.User.objects.get(username="initial-admin")
        self.assertEqual(user.email, "initial-admin@example.com")
        self.assertEqual(user.role, UserRole.ADMIN)
        self.assertTrue(user.is_staff)
        self.assertTrue(user.is_superuser)
        self.assertTrue(user.check_password("InitialPass123!"))
        self.assertIn("Created initial Oikos Admin", output.getvalue())

    def test_command_is_idempotent_and_does_not_reset_the_password(self):
        with patch.dict("os.environ", self.environment):
            call_command("seed_admin", stdout=StringIO())

        user = self.User.objects.get(username="initial-admin")
        original_password_hash = user.password
        changed_environment = {
            **self.environment,
            "OIKOS_ADMIN_PASSWORD": "DifferentPass123!",
        }

        output = StringIO()
        with patch.dict("os.environ", changed_environment):
            call_command("seed_admin", stdout=output)

        user.refresh_from_db()
        self.assertEqual(self.User.objects.filter(username="initial-admin").count(), 1)
        self.assertEqual(user.password, original_password_hash)
        self.assertTrue(user.check_password("InitialPass123!"))
        self.assertIn("already exists; no changes made", output.getvalue())

    def test_command_rejects_missing_configuration(self):
        empty_environment = {
            "OIKOS_ADMIN_USERNAME": "",
            "OIKOS_ADMIN_EMAIL": "",
            "OIKOS_ADMIN_PASSWORD": "",
        }

        with patch.dict("os.environ", empty_environment):
            with self.assertRaisesMessage(CommandError, "Missing required"):
                call_command("seed_admin")

    def test_command_rejects_a_conflicting_non_admin_user(self):
        self.User.objects.create_user(
            username="initial-admin",
            email="ordinary-user@example.com",
            password="ValidPass123!",
            role=UserRole.CELL_LEADER,
        )

        with patch.dict("os.environ", self.environment):
            with self.assertRaisesMessage(CommandError, "conflicts"):
                call_command("seed_admin")

    def test_command_rejects_same_admin_username_with_a_different_email(self):
        self.User.objects.create_superuser(
            username="initial-admin",
            email="different-admin@example.com",
            password="ValidPass123!",
        )

        with patch.dict("os.environ", self.environment):
            with self.assertRaisesMessage(CommandError, "conflicts"):
                call_command("seed_admin")

    def test_command_rejects_an_email_already_used_by_another_user(self):
        self.User.objects.create_user(
            username="ordinary-user",
            email="initial-admin@example.com",
            password="ValidPass123!",
            role=UserRole.CELL_LEADER,
        )

        with patch.dict("os.environ", self.environment):
            with self.assertRaisesMessage(CommandError, "is already in use"):
                call_command("seed_admin")

    def test_command_rejects_a_second_admin_with_different_credentials(self):
        self.User.objects.create_superuser(
            username="existing-admin",
            email="existing-admin@example.com",
            password="ValidPass123!",
        )

        with patch.dict("os.environ", self.environment):
            with self.assertRaisesMessage(CommandError, "already exists"):
                call_command("seed_admin")
