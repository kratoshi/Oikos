from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from accounts.invitation_services import hash_invitation_token
from accounts.models import UserInvitation
from accounts.roles import UserRole


class UserInvitationModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.User = get_user_model()
        cls.admin = cls.User.objects.create_superuser(
            username="admin",
            email="admin@example.org",
            password="ValidPass123!",
        )

    def test_database_rejects_admin_invitation_role(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            UserInvitation.objects.create(
                email="forged-admin@example.org",
                role=UserRole.ADMIN,
                invited_by=self.admin,
                token_hash=hash_invitation_token("admin-token"),
            )

    def test_database_rejects_case_insensitive_duplicate_pending_email(self):
        UserInvitation.objects.create(
            email="pending@example.org",
            role=UserRole.CELL_LEADER,
            invited_by=self.admin,
            token_hash=hash_invitation_token("first-token"),
        )

        with self.assertRaises(IntegrityError), transaction.atomic():
            UserInvitation.objects.create(
                email="PENDING@example.org",
                role=UserRole.AREA_LEADER,
                invited_by=self.admin,
                token_hash=hash_invitation_token("second-token"),
            )

    def test_non_pending_history_does_not_block_a_new_invitation(self):
        old_invitation = UserInvitation.objects.create(
            email="returning@example.org",
            role=UserRole.CELL_LEADER,
            invited_by=self.admin,
            token_hash=hash_invitation_token("old-token"),
            status="expired",
            expires_at=timezone.now() - timedelta(days=1),
        )
        new_invitation = UserInvitation.objects.create(
            email="RETURNING@example.org",
            role=UserRole.AREA_LEADER,
            invited_by=self.admin,
            token_hash=hash_invitation_token("new-token"),
        )

        self.assertNotEqual(old_invitation.pk, new_invitation.pk)


class UserInvitationAdminTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.admin = User.objects.create_superuser(
            username="admin-viewer",
            email="admin-viewer@example.org",
            password="ValidPass123!",
        )
        cls.invitation = UserInvitation.objects.create(
            email="read-only@example.org",
            role=UserRole.CELL_LEADER,
            invited_by=cls.admin,
            token_hash=hash_invitation_token("read-only-token"),
        )

    def setUp(self):
        self.client.force_login(self.admin)

    def test_invitation_admin_is_view_only_and_hides_token_hash(self):
        list_response = self.client.get(
            reverse("admin:accounts_userinvitation_changelist")
        )
        detail_response = self.client.get(
            reverse(
                "admin:accounts_userinvitation_change", args=[self.invitation.pk]
            )
        )
        add_response = self.client.get(reverse("admin:accounts_userinvitation_add"))

        self.assertEqual(list_response.status_code, 200)
        self.assertContains(list_response, "read-only@example.org")
        self.assertEqual(detail_response.status_code, 200)
        self.assertNotContains(detail_response, self.invitation.token_hash)
        self.assertEqual(add_response.status_code, 403)
