from datetime import date, timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.roles import UserRole
from firsttimers.services import create_first_timer
from followup.models import FollowUpNote, FollowUpStage


def create_role_users():
    User = get_user_model()
    users = {}
    for role in UserRole.values:
        username = f"followup-{role.replace('_', '-')}"
        create = (
            User.objects.create_superuser
            if role == UserRole.ADMIN
            else User.objects.create_user
        )
        users[role] = create(
            username=username,
            email=f"{username}@example.com",
            password=None,
            **({} if role == UserRole.ADMIN else {"role": role}),
        )
    return users


class FollowUpUpdateAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.users = create_role_users()
        cls.first_timer = create_first_timer(
            name="Ada Visitor",
            phone="08012345678",
            service_date=date(2026, 7, 20),
        )
        cls.follow_up = cls.first_timer.follow_up
        cls.url = reverse(
            "followup:update",
            kwargs={"follow_up_id": cls.follow_up.pk},
        )

    def test_management_roles_can_update_ordinary_stage(self):
        stages = (
            FollowUpStage.CONTACTED,
            FollowUpStage.VISITED_CALLED,
            FollowUpStage.INACTIVE,
        )
        roles = (
            UserRole.ADMIN,
            UserRole.COORDINATOR,
            UserRole.MEMBERSHIP_LEAD,
        )
        for role, stage in zip(roles, stages, strict=True):
            with self.subTest(role=role, stage=stage):
                self.client.force_authenticate(self.users[role])
                response = self.client.patch(
                    self.url,
                    {"stage": stage},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(response.data["stage"], stage)

    def test_anonymous_and_leader_roles_cannot_update_stage(self):
        response = self.client.patch(
            self.url,
            {"stage": FollowUpStage.CONTACTED},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

        for role in (UserRole.CELL_LEADER, UserRole.AREA_LEADER):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.patch(
                    self.url,
                    {"stage": FollowUpStage.CONTACTED},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_assigned_and_integrated_require_relationship_flows(self):
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        for stage in (FollowUpStage.ASSIGNED, FollowUpStage.INTEGRATED):
            with self.subTest(stage=stage):
                response = self.client.patch(
                    self.url,
                    {"stage": stage},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("stage", response.data)

        self.follow_up.refresh_from_db()
        self.assertEqual(self.follow_up.stage, FollowUpStage.NEW)

    def test_invalid_and_internal_fields_are_rejected(self):
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        invalid_stage = self.client.patch(
            self.url,
            {"stage": "unknown"},
            format="json",
        )
        internal_field = self.client.patch(
            self.url,
            {
                "stage": FollowUpStage.CONTACTED,
                "stage_changed_at": timezone.now(),
            },
            format="json",
        )

        self.assertEqual(invalid_stage.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(internal_field.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("stage_changed_at", internal_field.data)

    def test_real_transition_updates_stage_timestamp(self):
        original = self.follow_up.stage_changed_at
        later = timezone.now() + timedelta(hours=1)
        self.client.force_authenticate(self.users[UserRole.COORDINATOR])

        with patch("followup.models.timezone.now", return_value=later):
            response = self.client.patch(
                self.url,
                {"stage": FollowUpStage.CONTACTED},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.follow_up.refresh_from_db()
        self.assertGreater(self.follow_up.stage_changed_at, original)
        self.assertEqual(self.follow_up.stage_changed_at, later)

    def test_same_stage_keeps_stage_timestamp(self):
        original = self.follow_up.stage_changed_at
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        response = self.client.patch(
            self.url,
            {"stage": FollowUpStage.NEW},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.follow_up.refresh_from_db()
        self.assertEqual(self.follow_up.stage_changed_at, original)

    def test_update_endpoint_only_supports_patch(self):
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        for method in (self.client.get, self.client.put, self.client.delete):
            with self.subTest(method=method.__name__):
                response = method(self.url, {}, format="json")
                self.assertEqual(
                    response.status_code,
                    status.HTTP_405_METHOD_NOT_ALLOWED,
                )


class FollowUpNoteCreateAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.users = create_role_users()
        cls.first_timer = create_first_timer(
            name="Ada Visitor",
            phone="08012345678",
            service_date=date(2026, 7, 20),
        )
        cls.follow_up = cls.first_timer.follow_up
        cls.url = reverse(
            "followup:note-create",
            kwargs={"follow_up_id": cls.follow_up.pk},
        )

    def test_management_roles_can_append_attributed_notes(self):
        for role in (
            UserRole.ADMIN,
            UserRole.COORDINATOR,
            UserRole.MEMBERSHIP_LEAD,
        ):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.post(
                    self.url,
                    {"body": f"Note from {role}."},
                    format="json",
                )

                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                self.assertEqual(
                    response.data["authored_by"]["id"],
                    self.users[role].pk,
                )

        self.assertEqual(FollowUpNote.objects.count(), 3)

    def test_note_body_is_trimmed_and_existing_notes_are_preserved(self):
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        first = self.client.post(
            self.url,
            {"body": "  Called and welcomed.  "},
            format="json",
        )
        second = self.client.post(
            self.url,
            {"body": "Invited to cell."},
            format="json",
        )

        self.assertEqual(first.data["body"], "Called and welcomed.")
        self.assertEqual(
            list(
                self.follow_up.notes.values_list("body", flat=True)
            ),
            ["Called and welcomed.", "Invited to cell."],
        )
        self.assertNotEqual(first.data["id"], second.data["id"])

    def test_anonymous_user_cannot_add_note(self):
        response = self.client.post(
            self.url,
            {"body": "Not allowed."},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(FollowUpNote.objects.count(), 0)

    def test_leaders_cannot_add_note_before_cell_assignment_exists(self):
        for role in (UserRole.CELL_LEADER, UserRole.AREA_LEADER):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.post(
                    self.url,
                    {"body": "Not assigned to my cell yet."},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.assertEqual(FollowUpNote.objects.count(), 0)

    def test_blank_and_internal_note_fields_are_rejected(self):
        self.client.force_authenticate(self.users[UserRole.COORDINATOR])

        blank = self.client.post(self.url, {"body": "   "}, format="json")
        internal = self.client.post(
            self.url,
            {
                "body": "Valid note.",
                "authored_by": self.users[UserRole.CELL_LEADER].pk,
            },
            format="json",
        )

        self.assertEqual(blank.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("body", blank.data)
        self.assertEqual(internal.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("authored_by", internal.data)
        self.assertEqual(FollowUpNote.objects.count(), 0)

    def test_notes_endpoint_only_supports_post(self):
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        for method in (self.client.get, self.client.patch, self.client.delete):
            with self.subTest(method=method.__name__):
                response = method(self.url, {}, format="json")
                self.assertEqual(
                    response.status_code,
                    status.HTTP_405_METHOD_NOT_ALLOWED,
                )
