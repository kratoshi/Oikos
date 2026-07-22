from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from accounts.roles import UserRole


class UserAdminTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.User = get_user_model()
        cls.admin = cls.User.objects.create_superuser(
            username="django-admin",
            email="django-admin@example.com",
            password="ValidPass123!",
        )

    def setUp(self):
        self.client.force_login(self.admin)

    def test_all_oikos_roles_can_be_created_through_django_admin(self):
        add_url = reverse("admin:accounts_user_add")

        for index, role in enumerate(UserRole.values):
            username = f"admin-created-{index}"
            with self.subTest(role=role):
                response = self.client.post(
                    add_url,
                    {
                        "username": username,
                        "first_name": "Admin",
                        "last_name": "Created",
                        "email": f"{username}@example.com",
                        "role": role,
                        "usable_password": "true",
                        "password1": "ValidPass123!",
                        "password2": "ValidPass123!",
                    },
                )

                self.assertEqual(response.status_code, 302)
                created_user = self.User.objects.get(username=username)
                self.assertEqual(
                    response.headers["Location"],
                    reverse("admin:accounts_user_change", args=[created_user.pk]),
                )
                self.assertEqual(created_user.role, role)
                self.assertFalse(created_user.is_staff)
                self.assertFalse(created_user.is_superuser)

    def test_user_list_supports_role_filtering(self):
        response = self.client.get(
            reverse("admin:accounts_user_changelist"),
            {"role__exact": UserRole.COORDINATOR},
        )

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "role__exact=coordinator")
