from datetime import date, timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.test import TestCase
from django.utils import timezone

from accounts.roles import UserRole
from firsttimers.services import create_first_timer
from followup.models import FollowUpNote, FollowUpRecord, FollowUpStage
from followup.services import add_follow_up_note, transition_follow_up


class FollowUpTestCase(TestCase):
    def setUp(self):
        self.author = get_user_model().objects.create_user(
            username="membership",
            email="membership@example.com",
            password="ValidPass123!",
            role=UserRole.MEMBERSHIP_LEAD,
        )
        self.first_timer = create_first_timer(
            name="Ada Visitor",
            phone="08012345678",
            service_date=date(2026, 7, 19),
        )
        self.follow_up = self.first_timer.follow_up


class FollowUpModelTests(FollowUpTestCase):
    def test_stage_choices_have_canonical_values_and_labels(self):
        self.assertEqual(
            FollowUpStage.choices,
            [
                ("new", "New"),
                ("contacted", "Contacted"),
                ("visited_called", "Visited/Called"),
                ("assigned", "Assigned"),
                ("integrated", "Integrated"),
                ("inactive", "Inactive/Lost"),
            ],
        )

    def test_invalid_stage_is_rejected_by_validation_and_database(self):
        self.follow_up.stage = "unknown"
        with self.assertRaises(ValidationError) as error:
            self.follow_up.full_clean()
        self.assertIn("stage", error.exception.message_dict)

        with self.assertRaises(IntegrityError), transaction.atomic():
            FollowUpRecord.objects.filter(pk=self.follow_up.pk).update(
                stage="unknown"
            )

    def test_each_first_timer_has_only_one_follow_up_record(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            FollowUpRecord.objects.create(first_timer=self.first_timer)

    def test_stage_timestamp_changes_only_for_a_real_stage_change(self):
        original_changed_at = self.follow_up.stage_changed_at
        later = timezone.now() + timedelta(hours=1)

        with patch("followup.models.timezone.now", return_value=later):
            unchanged = transition_follow_up(
                follow_up_id=self.follow_up.pk,
                stage=FollowUpStage.NEW,
            )
            changed = transition_follow_up(
                follow_up_id=self.follow_up.pk,
                stage=FollowUpStage.CONTACTED,
            )

        self.assertEqual(unchanged.stage_changed_at, original_changed_at)
        self.assertEqual(changed.stage_changed_at, later)

    def test_stage_timestamp_cannot_be_changed_without_a_stage_change(self):
        original_changed_at = self.follow_up.stage_changed_at
        self.follow_up.stage_changed_at = timezone.now() + timedelta(hours=1)

        self.follow_up.save(update_fields={"stage_changed_at"})
        self.follow_up.refresh_from_db()

        self.assertEqual(self.follow_up.stage_changed_at, original_changed_at)

    def test_deleting_first_timer_cascades_follow_up_and_notes(self):
        add_follow_up_note(
            follow_up=self.follow_up,
            body="Called and welcomed.",
            authored_by=self.author,
        )

        self.first_timer.delete()

        self.assertEqual(FollowUpRecord.objects.count(), 0)
        self.assertEqual(FollowUpNote.objects.count(), 0)


class FollowUpServiceTests(FollowUpTestCase):
    def test_transition_rejects_unknown_stage(self):
        with self.assertRaises(ValidationError) as error:
            transition_follow_up(
                follow_up_id=self.follow_up.pk,
                stage="unknown",
            )

        self.assertIn("stage", error.exception.message_dict)
        self.follow_up.refresh_from_db()
        self.assertEqual(self.follow_up.stage, FollowUpStage.NEW)

    def test_notes_are_trimmed_and_appended_in_timeline_order(self):
        first = add_follow_up_note(
            follow_up=self.follow_up,
            body="  Called and welcomed. ",
            authored_by=self.author,
        )
        second = add_follow_up_note(
            follow_up=self.follow_up,
            body="Invited to the next cell meeting.",
            authored_by=self.author,
        )

        self.assertEqual(first.body, "Called and welcomed.")
        self.assertEqual(list(self.follow_up.notes.all()), [first, second])

    def test_adding_note_does_not_change_stage_timestamp(self):
        original_changed_at = self.follow_up.stage_changed_at

        add_follow_up_note(
            follow_up=self.follow_up,
            body="Called and welcomed.",
            authored_by=self.author,
        )
        self.follow_up.refresh_from_db()

        self.assertEqual(self.follow_up.stage_changed_at, original_changed_at)

    def test_blank_note_is_rejected(self):
        with self.assertRaises(ValidationError) as error:
            add_follow_up_note(
                follow_up=self.follow_up,
                body="   ",
                authored_by=self.author,
            )

        self.assertIn("body", error.exception.message_dict)
        self.assertEqual(FollowUpNote.objects.count(), 0)

    def test_note_author_is_protected_for_auditing(self):
        add_follow_up_note(
            follow_up=self.follow_up,
            body="Called and welcomed.",
            authored_by=self.author,
        )

        with self.assertRaises(ProtectedError):
            self.author.delete()
