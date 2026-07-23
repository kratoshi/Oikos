from datetime import date, timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.roles import UserRole
from firsttimers.models import FirstTimer, IntakeSource
from firsttimers.services import create_first_timer
from followup.models import FollowUpStage
from followup.services import add_follow_up_note, transition_follow_up


def create_role_users():
    User = get_user_model()
    users = {}
    for role in UserRole.values:
        username = role.replace("_", "-")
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


class PublicFirstTimerCreateAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.users = create_role_users()
        cls.url = reverse("firsttimers:list-create")
        cls.payload = {
            "name": "Ada Visitor",
            "phone": "08012345678",
        }

    def test_anonymous_user_can_create_first_timer_with_safe_response(self):
        response = self.client.post(self.url, self.payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            set(response.data),
            {"message", "reference"},
        )
        first_timer = FirstTimer.objects.get(reference=response.data["reference"])
        self.assertIsNone(first_timer.created_by)
        self.assertEqual(first_timer.intake_source, IntakeSource.PUBLIC_USHER)
        self.assertEqual(first_timer.service_date, timezone.localdate())
        self.assertEqual(first_timer.follow_up.stage, FollowUpStage.NEW)

    def test_management_roles_create_attributed_intakes(self):
        allowed_roles = (
            UserRole.ADMIN,
            UserRole.COORDINATOR,
            UserRole.MEMBERSHIP_LEAD,
            UserRole.CALL_CENTRE_MEMBER,
        )
        for index, role in enumerate(allowed_roles):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.post(
                    self.url,
                    {**self.payload, "phone": f"0800000000{index}"},
                    format="json",
                )

                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                first_timer = FirstTimer.objects.get(
                    reference=response.data["reference"]
                )
                self.assertEqual(first_timer.created_by, self.users[role])
                self.assertEqual(
                    first_timer.intake_source,
                    IntakeSource.AUTHENTICATED_STAFF,
                )

    def test_authenticated_leader_roles_cannot_submit(self):
        for role in (UserRole.CELL_LEADER, UserRole.AREA_LEADER):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.post(self.url, self.payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.assertEqual(FirstTimer.objects.count(), 0)

    def test_internal_and_unknown_fields_are_rejected(self):
        forbidden_fields = (
            "stage",
            "reference",
            "created_by",
            "intake_source",
            "assigned_to",
            "unexpected",
        )
        for field in forbidden_fields:
            with self.subTest(field=field):
                response = self.client.post(
                    self.url,
                    {**self.payload, field: "not-allowed"},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(field, response.data)

        self.assertEqual(FirstTimer.objects.count(), 0)

    def test_name_and_phone_are_required(self):
        for field in ("name", "phone"):
            with self.subTest(field=field):
                payload = {**self.payload}
                payload.pop(field)
                response = self.client.post(self.url, payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(field, response.data)

    def test_invalid_optional_fields_are_rejected(self):
        response = self.client.post(
            self.url,
            {
                **self.payload,
                "email": "not-an-email",
                "service_date": "not-a-date",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("email", response.data)
        self.assertIn("service_date", response.data)

    def test_shared_phone_numbers_are_allowed(self):
        first = self.client.post(self.url, self.payload, format="json")
        second = self.client.post(
            self.url,
            {**self.payload, "name": "Another Visitor"},
            format="json",
        )

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.assertEqual(FirstTimer.objects.count(), 2)
        self.assertNotEqual(first.data["reference"], second.data["reference"])

    def test_public_submission_is_immediately_visible_to_pipeline_management(self):
        create_response = self.client.post(self.url, self.payload, format="json")
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        list_response = self.client.get(self.url)

        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(list_response.status_code, status.HTTP_200_OK)
        self.assertEqual(list_response.data["count"], 1)
        self.assertEqual(
            list_response.data["results"][0]["reference"],
            create_response.data["reference"],
        )

    def test_create_endpoint_does_not_support_delete(self):
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        response = self.client.delete(self.url)

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)


class FirstTimerReadAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.users = create_role_users()
        cls.first_timer = create_first_timer(
            name="Ada Visitor",
            phone="08012345678",
            service_date=date(2026, 7, 6),
        )
        cls.list_url = reverse("firsttimers:list-create")
        cls.detail_url = reverse(
            "firsttimers:detail",
            kwargs={"reference": cls.first_timer.reference},
        )

    def test_anonymous_users_cannot_list_or_retrieve_records(self):
        for url in (self.list_url, self.detail_url):
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_management_roles_can_list_and_retrieve_records(self):
        for role in (
            UserRole.ADMIN,
            UserRole.COORDINATOR,
            UserRole.MEMBERSHIP_LEAD,
            UserRole.CALL_CENTRE_MEMBER,
        ):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])

                list_response = self.client.get(self.list_url)
                detail_response = self.client.get(self.detail_url)

                self.assertEqual(list_response.status_code, status.HTTP_200_OK)
                self.assertEqual(list_response.data["count"], 1)
                self.assertEqual(detail_response.status_code, status.HTTP_200_OK)
                self.assertEqual(
                    detail_response.data["reference"],
                    str(self.first_timer.reference),
                )

    def test_leaders_have_no_records_until_cell_assignment_exists(self):
        for role in (UserRole.CELL_LEADER, UserRole.AREA_LEADER):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])

                list_response = self.client.get(self.list_url)
                detail_response = self.client.get(self.detail_url)

                self.assertEqual(list_response.status_code, status.HTTP_200_OK)
                self.assertEqual(list_response.data["count"], 0)
                self.assertEqual(detail_response.status_code, status.HTTP_404_NOT_FOUND)

    def test_list_is_paginated_and_reports_total_count(self):
        create_first_timer(
            name="Bea Visitor",
            phone="08000000002",
            service_date=date(2026, 7, 13),
        )
        create_first_timer(
            name="Chi Visitor",
            phone="08000000003",
            service_date=date(2026, 7, 20),
        )
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        response = self.client.get(self.list_url, {"page_size": 2})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 3)
        self.assertEqual(len(response.data["results"]), 2)
        self.assertIsNotNone(response.data["next"])

    def test_stage_and_service_date_filters_can_be_combined(self):
        second = create_first_timer(
            name="Bea Visitor",
            phone="08000000002",
            service_date=date(2026, 7, 20),
        )
        transition_follow_up(
            follow_up_id=second.follow_up.pk,
            stage=FollowUpStage.CONTACTED,
        )
        self.client.force_authenticate(self.users[UserRole.COORDINATOR])

        response = self.client.get(
            self.list_url,
            {
                "stage": FollowUpStage.CONTACTED,
                "service_date_from": "2026-07-13",
                "service_date_to": "2026-07-23",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["name"], "Bea Visitor")

    def test_invalid_filters_return_validation_errors(self):
        invalid_queries = (
            {"stage": "unknown"},
            {"service_date_from": "not-a-date"},
            {
                "service_date_from": "2026-07-20",
                "service_date_to": "2026-07-10",
            },
            {"overdue": "perhaps"},
        )
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        for query in invalid_queries:
            with self.subTest(query=query):
                response = self.client.get(self.list_url, query)
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_overdue_filter_uses_the_seven_day_boundary_and_stage(self):
        recent = create_first_timer(
            name="Recent Visitor",
            phone="08000000002",
            service_date=date(2026, 7, 20),
        )
        visited = create_first_timer(
            name="Visited Visitor",
            phone="08000000003",
            service_date=date(2026, 7, 6),
        )
        transition_follow_up(
            follow_up_id=visited.follow_up.pk,
            stage=FollowUpStage.VISITED_CALLED,
        )
        fixed_now = timezone.now()
        cutoff = fixed_now - timedelta(days=7)
        type(self.first_timer.follow_up).objects.filter(
            pk=self.first_timer.follow_up.pk
        ).update(stage_changed_at=cutoff)
        type(recent.follow_up).objects.filter(pk=recent.follow_up.pk).update(
            stage_changed_at=fixed_now - timedelta(days=6)
        )
        type(visited.follow_up).objects.filter(pk=visited.follow_up.pk).update(
            stage_changed_at=fixed_now - timedelta(days=20)
        )
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        with (
            patch("firsttimers.views.overdue_cutoff", return_value=cutoff),
            patch("followup.utils.timezone.now", return_value=fixed_now),
        ):
            overdue_response = self.client.get(self.list_url, {"overdue": "true"})
            current_response = self.client.get(self.list_url, {"overdue": "false"})

        self.assertEqual(overdue_response.data["count"], 1)
        self.assertEqual(
            overdue_response.data["results"][0]["reference"],
            str(self.first_timer.reference),
        )
        self.assertEqual(current_response.data["count"], 2)

    def test_detail_contains_chronological_append_only_notes(self):
        first = add_follow_up_note(
            follow_up=self.first_timer.follow_up,
            body="Called and welcomed.",
            authored_by=self.users[UserRole.MEMBERSHIP_LEAD],
        )
        second = add_follow_up_note(
            follow_up=self.first_timer.follow_up,
            body="Invited to cell.",
            authored_by=self.users[UserRole.COORDINATOR],
        )
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        response = self.client.get(self.detail_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [note["id"] for note in response.data["follow_up"]["notes"]],
            [first.pk, second.pk],
        )

    def test_detail_endpoint_does_not_support_delete(self):
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        response = self.client.delete(self.detail_url)

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
