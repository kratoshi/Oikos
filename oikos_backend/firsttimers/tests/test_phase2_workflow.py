from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.roles import UserRole
from followup.models import FollowUpStage


class PhaseTwoWorkflowTests(APITestCase):
    def test_public_intake_to_persisted_stage_and_note_flow(self):
        membership_lead = get_user_model().objects.create_user(
            username="phase-two-membership",
            email="phase-two-membership@example.org",
            password=None,
            role=UserRole.MEMBERSHIP_LEAD,
        )
        list_url = reverse("firsttimers:list-create")

        create_response = self.client.post(
            list_url,
            {
                "name": "Ada Visitor",
                "phone": "08012345678",
                "email": "ada@example.org",
                "service_date": "2026-07-20",
            },
            format="json",
        )
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED)
        reference = create_response.data["reference"]

        self.client.force_authenticate(membership_lead)
        list_response = self.client.get(list_url)
        self.assertEqual(list_response.status_code, status.HTTP_200_OK)
        self.assertEqual(list_response.data["count"], 1)
        follow_up_id = list_response.data["results"][0]["follow_up"]["id"]

        stage_response = self.client.patch(
            reverse(
                "followup:update",
                kwargs={"follow_up_id": follow_up_id},
            ),
            {"stage": FollowUpStage.CONTACTED},
            format="json",
        )
        self.assertEqual(stage_response.status_code, status.HTTP_200_OK)

        note_response = self.client.post(
            reverse(
                "followup:note-create",
                kwargs={"follow_up_id": follow_up_id},
            ),
            {"body": "Called and welcomed."},
            format="json",
        )
        self.assertEqual(note_response.status_code, status.HTTP_201_CREATED)

        refreshed_detail = self.client.get(
            reverse(
                "firsttimers:detail",
                kwargs={"reference": reference},
            )
        )
        self.assertEqual(refreshed_detail.status_code, status.HTTP_200_OK)
        self.assertEqual(
            refreshed_detail.data["follow_up"]["stage"],
            FollowUpStage.CONTACTED,
        )
        self.assertEqual(
            refreshed_detail.data["follow_up"]["notes"][0]["body"],
            "Called and welcomed.",
        )
        self.assertEqual(
            refreshed_detail.data["follow_up"]["notes"][0]["authored_by"]["id"],
            membership_lead.pk,
        )
