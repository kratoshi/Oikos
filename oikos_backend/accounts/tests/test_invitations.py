import re
from datetime import timedelta
from smtplib import SMTPException
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.invitation_services import hash_invitation_token
from accounts.models import InvitationStatus, UserInvitation
from accounts.roles import UserRole


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    DEFAULT_FROM_EMAIL="Oikos <invites@example.org>",
    FRONTEND_URL="https://oikos.example.org",
)
class UserInvitationAPITests(APITestCase):
    password = "ValidPass123!"

    @classmethod
    def setUpTestData(cls):
        cls.User = get_user_model()
        cls.admin = cls.User.objects.create_superuser(
            username="admin",
            email="admin@example.org",
            password=cls.password,
        )
        cls.coordinator = cls.User.objects.create_user(
            username="coordinator",
            email="coordinator@example.org",
            password=cls.password,
            role=UserRole.COORDINATOR,
        )
        cls.other_coordinator = cls.User.objects.create_user(
            username="other-coordinator",
            email="other-coordinator@example.org",
            password=cls.password,
            role=UserRole.COORDINATOR,
        )
        cls.membership_lead = cls.User.objects.create_user(
            username="membership-lead",
            email="membership-lead@example.org",
            password=cls.password,
            role=UserRole.MEMBERSHIP_LEAD,
        )
        cls.call_centre_member = cls.User.objects.create_user(
            username="call-centre-member",
            email="call-centre-member@example.org",
            password=cls.password,
            role=UserRole.CALL_CENTRE_MEMBER,
        )
        cls.area_leader = cls.User.objects.create_user(
            username="area-leader",
            email="area-leader@example.org",
            password=cls.password,
            role=UserRole.AREA_LEADER,
        )
        cls.cell_leader = cls.User.objects.create_user(
            username="cell-leader",
            email="cell-leader@example.org",
            password=cls.password,
            role=UserRole.CELL_LEADER,
        )

    def test_admin_can_invite_every_non_admin_role(self):
        self.client.force_authenticate(self.admin)
        allowed_roles = (
            UserRole.COORDINATOR,
            UserRole.MEMBERSHIP_LEAD,
            UserRole.CALL_CENTRE_MEMBER,
            UserRole.AREA_LEADER,
            UserRole.CELL_LEADER,
        )

        for index, role in enumerate(allowed_roles):
            with self.subTest(role=role):
                response = self.client.post(
                    reverse("invitations:list-create"),
                    {"email": f"Invite-{index}@Example.ORG", "role": role},
                    format="json",
                )

                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                self.assertEqual(response.data["email"], f"invite-{index}@example.org")
                self.assertEqual(response.data["role"], role)
                self.assertNotIn("token", response.data)
                self.assertNotIn("token_hash", response.data)

        self.assertEqual(len(mail.outbox), len(allowed_roles))

    def test_coordinator_can_invite_only_area_and_cell_leaders(self):
        self.client.force_authenticate(self.coordinator)

        for index, role in enumerate((UserRole.AREA_LEADER, UserRole.CELL_LEADER)):
            with self.subTest(role=role):
                response = self.client.post(
                    reverse("invitations:list-create"),
                    {"email": f"leader-{index}@example.org", "role": role},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        for index, role in enumerate(
            (
                UserRole.ADMIN,
                UserRole.COORDINATOR,
                UserRole.MEMBERSHIP_LEAD,
                UserRole.CALL_CENTRE_MEMBER,
            )
        ):
            with self.subTest(role=role):
                response = self.client.post(
                    reverse("invitations:list-create"),
                    {"email": f"forbidden-{index}@example.org", "role": role},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_membership_lead_can_invite_only_call_centre_members(self):
        self.client.force_authenticate(self.membership_lead)

        allowed = self.client.post(
            reverse("invitations:list-create"),
            {
                "email": "call-centre@example.org",
                "role": UserRole.CALL_CENTRE_MEMBER,
            },
            format="json",
        )

        self.assertEqual(allowed.status_code, status.HTTP_201_CREATED)
        for index, role in enumerate(
            (
                UserRole.ADMIN,
                UserRole.COORDINATOR,
                UserRole.MEMBERSHIP_LEAD,
                UserRole.AREA_LEADER,
                UserRole.CELL_LEADER,
            )
        ):
            with self.subTest(role=role):
                response = self.client.post(
                    reverse("invitations:list-create"),
                    {"email": f"membership-forbidden-{index}@example.org", "role": role},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_other_roles_and_anonymous_users_cannot_manage_invitations(self):
        for user in (
            self.call_centre_member,
            self.area_leader,
            self.cell_leader,
            None,
        ):
            self.client.force_authenticate(user)
            with self.subTest(user=user):
                response = self.client.get(reverse("invitations:list-create"))
                expected = (
                    status.HTTP_401_UNAUTHORIZED
                    if user is None
                    else status.HTTP_403_FORBIDDEN
                )
                self.assertEqual(response.status_code, expected)

    def test_existing_user_and_duplicate_pending_email_are_rejected(self):
        self.client.force_authenticate(self.admin)

        existing_response = self.client.post(
            reverse("invitations:list-create"),
            {"email": "COORDINATOR@example.org", "role": UserRole.CELL_LEADER},
            format="json",
        )
        first_response = self.client.post(
            reverse("invitations:list-create"),
            {"email": "pending@example.org", "role": UserRole.CELL_LEADER},
            format="json",
        )
        duplicate_response = self.client.post(
            reverse("invitations:list-create"),
            {"email": "PENDING@example.org", "role": UserRole.AREA_LEADER},
            format="json",
        )

        self.assertEqual(existing_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(first_response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(duplicate_response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_creation_hashes_token_and_sends_both_email_formats(self):
        self.client.force_authenticate(self.admin)
        before = timezone.now()

        response = self.client.post(
            reverse("invitations:list-create"),
            {"email": "new-leader@example.org", "role": UserRole.AREA_LEADER},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        invitation = UserInvitation.objects.get(email="new-leader@example.org")
        raw_token = self._token_from_email(mail.outbox[0])
        self.assertNotEqual(invitation.token_hash, raw_token)
        self.assertEqual(invitation.token_hash, hash_invitation_token(raw_token))
        self.assertGreater(invitation.expires_at, before + timedelta(days=6))
        self.assertIn("Area Leader", mail.outbox[0].body)
        self.assertIn("https://oikos.example.org/accept-invite?token=", mail.outbox[0].body)
        self.assertEqual(len(mail.outbox[0].alternatives), 1)

    @patch(
        "accounts.invitation_services.EmailMultiAlternatives.send",
        side_effect=SMTPException("delivery failed"),
    )
    def test_delivery_failure_rolls_back_creation(self, mocked_send):
        self.client.force_authenticate(self.admin)

        response = self.client.post(
            reverse("invitations:list-create"),
            {"email": "failed@example.org", "role": UserRole.CELL_LEADER},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertFalse(UserInvitation.objects.filter(email="failed@example.org").exists())
        mocked_send.assert_called_once()

    def test_admin_lists_all_invitations(self):
        invitations = [
            self._make_invitation("admin-scope@example.org", UserRole.COORDINATOR),
            self._make_invitation("membership-scope@example.org", UserRole.MEMBERSHIP_LEAD),
            self._make_invitation(
                "call-centre-scope@example.org", UserRole.CALL_CENTRE_MEMBER
            ),
            self._make_invitation("area-scope@example.org", UserRole.AREA_LEADER),
            self._make_invitation("cell-scope@example.org", UserRole.CELL_LEADER),
        ]
        self.client.force_authenticate(self.admin)

        response = self.client.get(reverse("invitations:list-create"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual({item["id"] for item in response.data}, {item.pk for item in invitations})

    def test_coordinator_lists_all_area_and_cell_invites_regardless_of_inviter(self):
        visible = {
            self._make_invitation(
                "area-by-admin@example.org", UserRole.AREA_LEADER, self.admin
            ).pk,
            self._make_invitation(
                "cell-by-other@example.org",
                UserRole.CELL_LEADER,
                self.other_coordinator,
            ).pk,
        }
        self._make_invitation(
            "coordinator-by-admin@example.org", UserRole.COORDINATOR, self.admin
        )
        self._make_invitation(
            "membership-by-admin@example.org", UserRole.MEMBERSHIP_LEAD, self.admin
        )
        self.client.force_authenticate(self.coordinator)

        response = self.client.get(reverse("invitations:list-create"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual({item["id"] for item in response.data}, visible)

    def test_membership_lead_lists_all_call_centre_invites_regardless_of_inviter(self):
        visible = {
            self._make_invitation(
                "call-centre-by-admin@example.org",
                UserRole.CALL_CENTRE_MEMBER,
                self.admin,
            ).pk,
            self._make_invitation(
                "call-centre-by-membership@example.org",
                UserRole.CALL_CENTRE_MEMBER,
                self.membership_lead,
            ).pk,
        }
        self._make_invitation(
            "area-hidden@example.org", UserRole.AREA_LEADER, self.admin
        )
        self.client.force_authenticate(self.membership_lead)

        response = self.client.get(reverse("invitations:list-create"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual({item["id"] for item in response.data}, visible)

    def test_membership_lead_can_resend_and_revoke_call_centre_invites(self):
        resend_invite = self._make_invitation(
            "call-centre-resend@example.org",
            UserRole.CALL_CENTRE_MEMBER,
            self.admin,
            token="call-centre-resend-token",
        )
        revoke_invite = self._make_invitation(
            "call-centre-revoke@example.org",
            UserRole.CALL_CENTRE_MEMBER,
            self.membership_lead,
        )
        self.client.force_authenticate(self.membership_lead)

        resend_response = self.client.post(
            reverse("invitations:resend", args=[resend_invite.pk]), format="json"
        )
        revoke_response = self.client.post(
            reverse("invitations:revoke", args=[revoke_invite.pk]), format="json"
        )

        self.assertEqual(resend_response.status_code, status.HTTP_200_OK)
        self.assertEqual(revoke_response.status_code, status.HTTP_200_OK)
        self.assertEqual(revoke_response.data["status"], InvitationStatus.REVOKED)

    def test_coordinator_can_resend_and_revoke_leader_invites_from_other_users(self):
        resend_token = "resend-original-token"
        resend_invite = self._make_invitation(
            "resend@example.org",
            UserRole.AREA_LEADER,
            self.admin,
            token=resend_token,
        )
        revoke_token = "revoke-original-token"
        revoke_invite = self._make_invitation(
            "revoke@example.org",
            UserRole.CELL_LEADER,
            self.other_coordinator,
            token=revoke_token,
        )
        self.client.force_authenticate(self.coordinator)

        resend_response = self.client.post(
            reverse("invitations:resend", args=[resend_invite.pk]), format="json"
        )
        revoke_response = self.client.post(
            reverse("invitations:revoke", args=[revoke_invite.pk]), format="json"
        )

        self.assertEqual(resend_response.status_code, status.HTTP_200_OK)
        self.assertEqual(revoke_response.status_code, status.HTTP_200_OK)
        self.assertEqual(revoke_response.data["status"], InvitationStatus.REVOKED)
        resend_invite.refresh_from_db()
        self.assertNotEqual(
            resend_invite.token_hash, hash_invitation_token(resend_token)
        )

    def test_coordinator_cannot_manage_non_leader_invitation(self):
        invitation = self._make_invitation(
            "membership@example.org", UserRole.MEMBERSHIP_LEAD, self.admin
        )
        self.client.force_authenticate(self.coordinator)

        response = self.client.post(
            reverse("invitations:revoke", args=[invitation.pk]), format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_resend_rotates_token_and_invalidates_previous_token(self):
        old_token = "old-token"
        invitation = self._make_invitation(
            "rotate@example.org", UserRole.CELL_LEADER, token=old_token
        )
        self.client.force_authenticate(self.admin)

        response = self.client.post(
            reverse("invitations:resend", args=[invitation.pk]), format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        new_token = self._token_from_email(mail.outbox[0])
        old_response = self.client.get(
            reverse("invitations:validate"), {"token": old_token}
        )
        new_response = self.client.get(
            reverse("invitations:validate"), {"token": new_token}
        )
        self.assertEqual(old_response.data, {"valid": False, "status": "invalid"})
        self.assertTrue(new_response.data["valid"])

    @patch(
        "accounts.invitation_services.EmailMultiAlternatives.send",
        side_effect=SMTPException("delivery failed"),
    )
    def test_resend_delivery_failure_preserves_current_token(self, mocked_send):
        token = "still-valid-token"
        invitation = self._make_invitation(
            "resend-failure@example.org", UserRole.CELL_LEADER, token=token
        )
        original_expiry = invitation.expires_at
        self.client.force_authenticate(self.admin)

        response = self.client.post(
            reverse("invitations:resend", args=[invitation.pk]), format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        invitation.refresh_from_db()
        self.assertEqual(invitation.token_hash, hash_invitation_token(token))
        self.assertEqual(invitation.expires_at, original_expiry)
        mocked_send.assert_called_once()

    def test_validate_reports_valid_invalid_expired_revoked_and_accepted_states(self):
        valid_token = "valid-token"
        self._make_invitation(
            "valid@example.org", UserRole.AREA_LEADER, token=valid_token
        )
        expired_token = "expired-token"
        expired = self._make_invitation(
            "expired@example.org",
            UserRole.CELL_LEADER,
            token=expired_token,
            expires_at=timezone.now() - timedelta(seconds=1),
        )
        revoked_token = "revoked-token"
        self._make_invitation(
            "revoked@example.org",
            UserRole.CELL_LEADER,
            token=revoked_token,
            status_value=InvitationStatus.REVOKED,
        )
        accepted_token = "accepted-token"
        self._make_invitation(
            "accepted@example.org",
            UserRole.CELL_LEADER,
            token=accepted_token,
            status_value=InvitationStatus.ACCEPTED,
        )
        self.client.force_authenticate(None)

        valid_response = self.client.get(
            reverse("invitations:validate"), {"token": valid_token}
        )
        invalid_response = self.client.get(
            reverse("invitations:validate"), {"token": "tampered"}
        )
        missing_response = self.client.get(reverse("invitations:validate"))
        expired_response = self.client.get(
            reverse("invitations:validate"), {"token": expired_token}
        )
        revoked_response = self.client.get(
            reverse("invitations:validate"), {"token": revoked_token}
        )
        accepted_response = self.client.get(
            reverse("invitations:validate"), {"token": accepted_token}
        )

        self.assertTrue(valid_response.data["valid"])
        self.assertEqual(valid_response.data["email"], "valid@example.org")
        self.assertEqual(valid_response.data["role"], UserRole.AREA_LEADER)
        self.assertEqual(invalid_response.data, {"valid": False, "status": "invalid"})
        self.assertEqual(missing_response.data, {"valid": False, "status": "invalid"})
        self.assertEqual(expired_response.data, {"valid": False, "status": "expired"})
        self.assertEqual(revoked_response.data, {"valid": False, "status": "revoked"})
        self.assertEqual(accepted_response.data, {"valid": False, "status": "accepted"})
        expired.refresh_from_db()
        self.assertEqual(expired.status, InvitationStatus.EXPIRED)

    def test_acceptance_creates_fixed_user_once_and_supports_first_login(self):
        token = "accept-once-token"
        invitation = self._make_invitation(
            "invitee@example.org", UserRole.CELL_LEADER, token=token
        )
        payload = {
            "token": token,
            "first_name": "Ada",
            "last_name": "Leader",
            "username": "ada-leader",
            "password": self.password,
            "password_confirm": self.password,
            "email": "forged@example.org",
            "role": UserRole.ADMIN,
        }
        self.client.force_authenticate(None)

        response = self.client.post(
            reverse("invitations:accept"), payload, format="json"
        )
        second_response = self.client.post(
            reverse("invitations:accept"), payload, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(second_response.data["status"], InvitationStatus.ACCEPTED)
        user = self.User.objects.get(username="ada-leader")
        self.assertEqual(user.email, "invitee@example.org")
        self.assertEqual(user.role, UserRole.CELL_LEADER)
        self.assertEqual(user.first_name, "Ada")
        self.assertTrue(user.check_password(self.password))
        self.assertEqual(self.User.objects.filter(email="invitee@example.org").count(), 1)
        invitation.refresh_from_db()
        self.assertEqual(invitation.status, InvitationStatus.ACCEPTED)
        self.assertIsNotNone(invitation.accepted_at)

        login_response = self.client.post(
            reverse("accounts:login"),
            {"username": "ada-leader", "password": self.password},
            format="json",
        )
        self.assertEqual(login_response.status_code, status.HTTP_200_OK)

    def test_every_permitted_inviter_role_combination_can_onboard_and_log_in(self):
        combinations = (
            (self.admin, UserRole.COORDINATOR),
            (self.admin, UserRole.MEMBERSHIP_LEAD),
            (self.admin, UserRole.CALL_CENTRE_MEMBER),
            (self.admin, UserRole.AREA_LEADER),
            (self.admin, UserRole.CELL_LEADER),
            (self.coordinator, UserRole.AREA_LEADER),
            (self.coordinator, UserRole.CELL_LEADER),
            (self.membership_lead, UserRole.CALL_CENTRE_MEMBER),
        )
        self.client.force_authenticate(None)

        for index, (inviter, role) in enumerate(combinations):
            token = f"combination-token-{index}"
            email = f"combination-{index}@example.org"
            username = f"combination-{index}"
            self._make_invitation(
                email,
                role,
                invited_by=inviter,
                token=token,
            )
            with self.subTest(inviter=inviter.role, role=role):
                accept_response = self.client.post(
                    reverse("invitations:accept"),
                    {
                        "token": token,
                        "first_name": "Invited",
                        "last_name": "Leader",
                        "username": username,
                        "password": self.password,
                        "password_confirm": self.password,
                    },
                    format="json",
                )
                login_response = self.client.post(
                    reverse("accounts:login"),
                    {"username": username, "password": self.password},
                    format="json",
                )

                self.assertEqual(accept_response.status_code, status.HTTP_201_CREATED)
                self.assertEqual(login_response.status_code, status.HTTP_200_OK)
                self.assertEqual(self.User.objects.get(username=username).role, role)

    def test_acceptance_rejects_bad_token_states_without_creating_user(self):
        revoked_token = "accept-revoked-token"
        self._make_invitation(
            "accept-revoked@example.org",
            UserRole.CELL_LEADER,
            token=revoked_token,
            status_value=InvitationStatus.REVOKED,
        )
        self.client.force_authenticate(None)
        payload = {
            "first_name": "Ada",
            "last_name": "Leader",
            "username": "never-created",
            "password": self.password,
            "password_confirm": self.password,
        }

        for token, expected_state in (
            ("tampered", "invalid"),
            (revoked_token, InvitationStatus.REVOKED),
        ):
            with self.subTest(state=expected_state):
                response = self.client.post(
                    reverse("invitations:accept"),
                    {**payload, "token": token},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(response.data["status"], expected_state)

        self.assertFalse(self.User.objects.filter(username="never-created").exists())

    def test_acceptance_validates_password_confirmation_strength_and_username(self):
        self.User.objects.create_user(
            username="already-used",
            email="already-used@example.org",
            password=self.password,
            role=UserRole.CELL_LEADER,
        )
        self.client.force_authenticate(None)

        cases = (
            ("mismatch-token", "mismatch@example.org", "new-name", "short", "other"),
            ("weak-token", "weak@example.org", "new-name", "12345678", "12345678"),
            (
                "invalid-username-token",
                "invalid-username@example.org",
                "not valid",
                self.password,
                self.password,
            ),
            (
                "username-token",
                "username@example.org",
                "already-used",
                self.password,
                self.password,
            ),
        )
        for token, email, username, password, confirmation in cases:
            self._make_invitation(email, UserRole.CELL_LEADER, token=token)
            with self.subTest(token=token):
                response = self.client.post(
                    reverse("invitations:accept"),
                    {
                        "token": token,
                        "first_name": "Ada",
                        "last_name": "Leader",
                        "username": username,
                        "password": password,
                        "password_confirm": confirmation,
                    },
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def _make_invitation(
        self,
        email,
        role,
        invited_by=None,
        *,
        token=None,
        expires_at=None,
        status_value=InvitationStatus.PENDING,
    ):
        token = token or f"token-{email}"
        return UserInvitation.objects.create(
            email=email,
            role=role,
            invited_by=invited_by or self.admin,
            token_hash=hash_invitation_token(token),
            expires_at=expires_at or timezone.now() + timedelta(days=7),
            status=status_value,
        )

    @staticmethod
    def _token_from_email(message):
        match = re.search(r"accept-invite\?token=([^\s<]+)", message.body)
        if match is None:
            raise AssertionError("Invitation token was not found in the email.")
        return match.group(1)
