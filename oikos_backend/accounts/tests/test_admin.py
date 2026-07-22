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

    def test_direct_user_creation_is_disabled_in_django_admin(self):
        add_url = reverse("admin:accounts_user_add")

        get_response = self.client.get(add_url)
        post_response = self.client.post(
            add_url,
            {
                "username": "admin-created",
                "email": "admin-created@example.com",
                "role": UserRole.ADMIN,
                "password1": "ValidPass123!",
                "password2": "ValidPass123!",
            },
        )

        self.assertEqual(get_response.status_code, 403)
        self.assertEqual(post_response.status_code, 403)
        self.assertFalse(self.User.objects.filter(username="admin-created").exists())

    def test_existing_non_admin_user_can_be_maintained(self):
        user = self.User.objects.create_user(
            username="cell-leader",
            email="cell-leader@example.com",
            password="ValidPass123!",
            role=UserRole.CELL_LEADER,
        )

        response = self.client.post(
            reverse("admin:accounts_user_change", args=[user.pk]),
            self._change_payload(
                user,
                first_name="Updated",
                role=UserRole.AREA_LEADER,
            ),
        )

        self.assertEqual(response.status_code, 302)
        user.refresh_from_db()
        self.assertEqual(user.first_name, "Updated")
        self.assertEqual(user.role, UserRole.AREA_LEADER)

    def test_existing_non_admin_user_cannot_be_promoted_to_admin(self):
        user = self.User.objects.create_user(
            username="coordinator",
            email="coordinator@example.com",
            password="ValidPass123!",
            role=UserRole.COORDINATOR,
        )

        response = self.client.post(
            reverse("admin:accounts_user_change", args=[user.pk]),
            self._change_payload(user, role=UserRole.ADMIN),
        )

        self.assertEqual(response.status_code, 200)
        user.refresh_from_db()
        self.assertEqual(user.role, UserRole.COORDINATOR)
        self.assertContains(response, "Select a valid choice")

    def test_seeded_admin_role_cannot_be_changed(self):
        response = self.client.post(
            reverse("admin:accounts_user_change", args=[self.admin.pk]),
            self._change_payload(self.admin, role=UserRole.CELL_LEADER),
        )

        self.assertEqual(response.status_code, 302)
        self.admin.refresh_from_db()
        self.assertEqual(self.admin.role, UserRole.ADMIN)

    @staticmethod
    def _change_payload(user, **overrides):
        payload = {
            "username": user.username,
            "password": user.password,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "email": user.email,
            "role": user.role,
            "is_active": "on" if user.is_active else "",
            "is_staff": "on" if user.is_staff else "",
            "is_superuser": "on" if user.is_superuser else "",
            "date_joined_0": user.date_joined.strftime("%Y-%m-%d"),
            "date_joined_1": user.date_joined.strftime("%H:%M:%S"),
            "groups": [],
            "user_permissions": [],
            "_save": "Save",
        }
        payload.update(overrides)
        return payload

    def test_user_list_supports_role_filtering(self):
        response = self.client.get(
            reverse("admin:accounts_user_changelist"),
            {"role__exact": UserRole.COORDINATOR},
        )

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "role__exact=coordinator")
