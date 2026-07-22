from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase

from accounts.roles import UserRole


class UserModelTests(TestCase):
    def setUp(self):
        self.User = get_user_model()

    def test_all_non_admin_roles_can_be_created(self):
        non_admin_roles = [role for role in UserRole.values if role != UserRole.ADMIN]

        for index, role in enumerate(non_admin_roles):
            with self.subTest(role=role):
                user = self.User.objects.create_user(
                    username=f"user-{index}",
                    email=f"user-{index}@example.com",
                    password="ValidPass123!",
                    role=role,
                )

                self.assertEqual(user.role, role)
                self.assertFalse(user.is_staff)
                self.assertFalse(user.is_superuser)

    def test_create_user_rejects_the_admin_role(self):
        with self.assertRaisesMessage(ValueError, "seed_admin management command"):
            self.User.objects.create_user(
                username="ordinary-admin",
                email="ordinary-admin@example.com",
                password="ValidPass123!",
                role=UserRole.ADMIN,
            )

    def test_create_user_requires_a_role(self):
        with self.assertRaisesMessage(ValueError, "A role is required"):
            self.User.objects.create_user(
                username="no-role",
                email="no-role@example.com",
                password="ValidPass123!",
            )

    def test_create_user_requires_an_email(self):
        with self.assertRaisesMessage(ValueError, "An email address is required"):
            self.User.objects.create_user(
                username="no-email",
                password="ValidPass123!",
                role=UserRole.CELL_LEADER,
            )

    def test_manager_rejects_an_invalid_role(self):
        with self.assertRaisesMessage(ValueError, "is not a valid Oikos user role"):
            self.User.objects.create_user(
                username="invalid-role",
                email="invalid-role@example.com",
                password="ValidPass123!",
                role="usher",
            )

    def test_email_address_must_be_unique(self):
        self.User.objects.create_user(
            username="first-user",
            email="shared@example.com",
            password="ValidPass123!",
            role=UserRole.CELL_LEADER,
        )

        with self.assertRaises(IntegrityError), transaction.atomic():
            self.User.objects.create_user(
                username="second-user",
                email="shared@example.com",
                password="ValidPass123!",
                role=UserRole.AREA_LEADER,
            )

    def test_model_validation_rejects_an_invalid_role(self):
        user = self.User(
            username="invalid-model-role",
            email="invalid-model-role@example.com",
            role="usher",
        )

        with self.assertRaises(ValidationError) as error:
            user.full_clean()

        self.assertIn("role", error.exception.message_dict)

    def test_database_constraint_rejects_an_invalid_role(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            self.User.objects.create(
                username="invalid-database-role",
                email="invalid-database-role@example.com",
                role="usher",
            )

    def test_create_superuser_assigns_admin_role_and_django_privileges(self):
        user = self.User.objects.create_superuser(
            username="admin",
            email="admin@example.com",
            password="ValidPass123!",
        )

        self.assertEqual(user.role, UserRole.ADMIN)
        self.assertTrue(user.is_staff)
        self.assertTrue(user.is_superuser)

    def test_create_superuser_rejects_a_non_admin_role(self):
        with self.assertRaisesMessage(ValueError, "must have the Admin role"):
            self.User.objects.create_superuser(
                username="coordinator-superuser",
                email="coordinator-superuser@example.com",
                password="ValidPass123!",
                role=UserRole.COORDINATOR,
            )

    def test_display_name_prefers_full_name_and_falls_back_to_username(self):
        named_user = self.User(
            username="kay",
            email="kay@example.com",
            first_name="Kay",
            last_name="Leader",
            role=UserRole.COORDINATOR,
        )
        unnamed_user = self.User(
            username="cell-leader",
            email="cell-leader@example.com",
            role=UserRole.CELL_LEADER,
        )

        self.assertEqual(str(named_user), "Kay Leader")
        self.assertEqual(str(unnamed_user), "cell-leader")
