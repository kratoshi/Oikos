from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken

from accounts.roles import UserRole


class AuthenticationAPITests(APITestCase):
    password = "ValidPass123!"

    @classmethod
    def setUpTestData(cls):
        cls.User = get_user_model()
        cls.users = {}

        for role in UserRole.values:
            username = role.replace("_", "-")
            create = (
                cls.User.objects.create_superuser
                if role == UserRole.ADMIN
                else cls.User.objects.create_user
            )
            cls.users[role] = create(
                username=username,
                email=f"{username}@example.com",
                password=cls.password,
                **({} if role == UserRole.ADMIN else {"role": role}),
            )

    def test_every_role_can_log_in_and_receive_a_token_pair(self):
        for role, user in self.users.items():
            with self.subTest(role=role):
                response = self.client.post(
                    reverse("accounts:login"),
                    {"username": user.username, "password": self.password},
                    format="json",
                )

                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(set(response.data), {"access", "refresh"})
                self.assertEqual(
                    AccessToken(response.data["access"])["user_id"], str(user.pk)
                )

    def test_invalid_credentials_are_rejected(self):
        response = self.client.post(
            reverse("accounts:login"),
            {"username": "coordinator", "password": "incorrect-password"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn("detail", response.data)

    def test_missing_credentials_are_rejected(self):
        response = self.client.post(
            reverse("accounts:login"),
            {"username": "coordinator"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("password", response.data)

    def test_inactive_user_cannot_log_in(self):
        user = self.users[UserRole.CELL_LEADER]
        user.is_active = False
        user.save(update_fields=["is_active"])

        response = self.client.post(
            reverse("accounts:login"),
            {"username": user.username, "password": self.password},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_refresh_token_returns_a_new_access_token(self):
        login_response = self._login(UserRole.MEMBERSHIP_LEAD)

        response = self.client.post(
            reverse("accounts:refresh"),
            {"refresh": login_response.data["refresh"]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(set(response.data), {"access"})
        AccessToken(response.data["access"])

    def test_invalid_refresh_token_is_rejected(self):
        response = self.client.post(
            reverse("accounts:refresh"),
            {"refresh": "not-a-token"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn("detail", response.data)

    def test_current_user_endpoint_returns_safe_profile_and_role(self):
        user = self.users[UserRole.COORDINATOR]
        user.first_name = "Cora"
        user.last_name = "Coordinator"
        user.save(update_fields=["first_name", "last_name"])
        login_response = self._login(UserRole.COORDINATOR)
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {login_response.data['access']}"
        )

        response = self.client.get(reverse("accounts:me"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {
                "id": user.pk,
                "username": user.username,
                "email": user.email,
                "first_name": "Cora",
                "last_name": "Coordinator",
                "role": UserRole.COORDINATOR,
            },
        )

    def test_current_user_endpoint_requires_authentication(self):
        response = self.client.get(reverse("accounts:me"))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_current_user_endpoint_rejects_a_malformed_access_token(self):
        self.client.credentials(HTTP_AUTHORIZATION="Bearer not-a-token")

        response = self.client.get(reverse("accounts:me"))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def _login(self, role):
        user = self.users[role]
        response = self.client.post(
            reverse("accounts:login"),
            {"username": user.username, "password": self.password},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return response
