from datetime import date
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase

from accounts.roles import UserRole
from firsttimers.models import FirstTimer, IntakeSource
from firsttimers.services import create_first_timer
from followup.models import FollowUpRecord, FollowUpStage


class FirstTimerServiceTests(TestCase):
    submission = {
        "name": "Ada Visitor",
        "phone": "08012345678",
        "service_date": date(2026, 7, 19),
    }

    def test_anonymous_intake_creates_new_follow_up(self):
        first_timer = create_first_timer(
            **self.submission,
            created_by=AnonymousUser(),
        )

        self.assertIsNone(first_timer.created_by)
        self.assertEqual(first_timer.intake_source, IntakeSource.PUBLIC_USHER)
        self.assertEqual(first_timer.follow_up.stage, FollowUpStage.NEW)
        self.assertEqual(FollowUpRecord.objects.count(), 1)

    def test_authenticated_intake_records_creator_and_source(self):
        creator = get_user_model().objects.create_user(
            username="membership",
            email="membership@example.com",
            password="ValidPass123!",
            role=UserRole.MEMBERSHIP_LEAD,
        )

        first_timer = create_first_timer(
            **self.submission,
            created_by=creator,
        )

        self.assertEqual(first_timer.created_by, creator)
        self.assertEqual(
            first_timer.intake_source,
            IntakeSource.AUTHENTICATED_STAFF,
        )

    def test_optional_fields_are_stored_and_values_are_trimmed(self):
        first_timer = create_first_timer(
            name="  Ada Visitor  ",
            phone="  08012345678 ",
            email=" ada@example.com ",
            address="  1 Oikos Way ",
            service_date=self.submission["service_date"],
            how_heard="  A friend ",
            invited_by="  Grace ",
        )

        self.assertEqual(first_timer.name, "Ada Visitor")
        self.assertEqual(first_timer.phone, "08012345678")
        self.assertEqual(first_timer.email, "ada@example.com")
        self.assertEqual(first_timer.address, "1 Oikos Way")
        self.assertEqual(first_timer.how_heard, "A friend")
        self.assertEqual(first_timer.invited_by, "Grace")

    def test_shared_phone_numbers_are_allowed(self):
        first = create_first_timer(**self.submission)
        second = create_first_timer(
            **{**self.submission, "name": "Another Visitor"}
        )

        self.assertEqual(first.phone, second.phone)
        self.assertNotEqual(first.reference, second.reference)

    def test_blank_name_or_phone_is_rejected(self):
        for field in ("name", "phone"):
            with self.subTest(field=field):
                payload = {**self.submission, field: "   "}
                with self.assertRaises(ValidationError) as error:
                    create_first_timer(**payload)
                self.assertIn(field, error.exception.message_dict)

        self.assertEqual(FirstTimer.objects.count(), 0)

    def test_first_timer_and_follow_up_creation_are_atomic(self):
        with patch(
            "firsttimers.services.FollowUpRecord.objects.create",
            side_effect=RuntimeError("follow-up unavailable"),
        ):
            with self.assertRaisesMessage(RuntimeError, "follow-up unavailable"):
                create_first_timer(**self.submission)

        self.assertEqual(FirstTimer.objects.count(), 0)


class FirstTimerModelConstraintTests(TestCase):
    def test_database_rejects_public_source_with_authenticated_creator(self):
        creator = get_user_model().objects.create_user(
            username="coordinator",
            email="coordinator@example.com",
            password="ValidPass123!",
            role=UserRole.COORDINATOR,
        )

        with self.assertRaises(IntegrityError), transaction.atomic():
            FirstTimer.objects.create(
                **FirstTimerServiceTests.submission,
                created_by=creator,
                intake_source=IntakeSource.PUBLIC_USHER,
            )

    def test_creator_deletion_preserves_intake_history(self):
        creator = get_user_model().objects.create_user(
            username="membership",
            email="membership@example.com",
            password="ValidPass123!",
            role=UserRole.MEMBERSHIP_LEAD,
        )
        first_timer = create_first_timer(
            **FirstTimerServiceTests.submission,
            created_by=creator,
        )

        creator.delete()
        first_timer.refresh_from_db()

        self.assertIsNone(first_timer.created_by)
        self.assertEqual(
            first_timer.intake_source,
            IntakeSource.AUTHENTICATED_STAFF,
        )
