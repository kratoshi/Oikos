from datetime import datetime, time, timedelta
from unittest.mock import patch

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.roles import UserRole
from cellgroups.access import can_view_first_timer_cell_activity
from cellgroups.models import (
    AttendanceRecord,
    AttendanceSubmission,
    CellMember,
    CellMembership,
    CellMemberStatus,
    MeetingDay,
    MembershipEndReason,
)
from cellgroups.services import (
    attendance_snapshot,
    create_cell_group,
    create_existing_cell_member,
    create_first_timer_cell_member,
    submit_cell_attendance,
)
from firsttimers.services import create_first_timer


class AttendanceTestMixin:
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.users = {}
        for role in UserRole.values:
            create = (
                User.objects.create_superuser
                if role == UserRole.ADMIN
                else User.objects.create_user
            )
            username = f"attendance-{role.replace('_', '-')}"
            cls.users[role] = create(
                username=username,
                email=f"{username}@example.org",
                password=None,
                **({} if role == UserRole.ADMIN else {"role": role}),
            )
        cls.other_cell_leader = User.objects.create_user(
            username="attendance-other-cell",
            email="attendance-other-cell@example.org",
            password=None,
            role=UserRole.CELL_LEADER,
        )
        cls.other_area_leader = User.objects.create_user(
            username="attendance-other-area",
            email="attendance-other-area@example.org",
            password=None,
            role=UserRole.AREA_LEADER,
        )

    def create_group(self, **overrides):
        values = {
            "name": "Grace Cell",
            "leader": self.users[UserRole.CELL_LEADER],
            "area_leader": self.users[UserRole.AREA_LEADER],
            "meeting_day": MeetingDay.SATURDAY,
            "meeting_time": time(17, 0),
            "location": "1 Oikos Way",
            "capacity": 20,
        }
        values.update(overrides)
        return create_cell_group(**values)

    def create_member(self, cell_group, name, *, started_at, inactive=False):
        member = create_existing_cell_member(
            cell_group=cell_group,
            name=name,
        )
        membership = member.current_membership
        CellMembership.objects.filter(pk=membership.pk).update(
            started_at=started_at
        )
        membership.refresh_from_db()
        if inactive:
            member.status = CellMemberStatus.INACTIVE
            member.save(update_fields=("status",))
        return member, membership

    @staticmethod
    def meeting_at(cell_group, meeting_date):
        return timezone.make_aware(
            datetime.combine(meeting_date, cell_group.meeting_time),
            timezone.get_current_timezone(),
        )


class AttendanceModelAndServiceTests(AttendanceTestMixin, TestCase):
    def setUp(self):
        self.group = self.create_group()
        self.meeting_date = timezone.localdate() - timedelta(days=2)
        self.meeting_at_value = self.meeting_at(
            self.group,
            self.meeting_date,
        )

    def test_complete_roster_submission_marks_omissions_absent_and_includes_inactive(self):
        present, present_membership = self.create_member(
            self.group,
            "Present Member",
            started_at=self.meeting_at_value - timedelta(days=10),
        )
        absent, absent_membership = self.create_member(
            self.group,
            "Inactive Omitted Member",
            started_at=self.meeting_at_value - timedelta(days=10),
            inactive=True,
        )

        snapshot, created = submit_cell_attendance(
            cell_group=self.group,
            meeting_date=self.meeting_date,
            present_member_ids=[present.pk],
            submitted_by=self.users[UserRole.CELL_LEADER],
        )

        self.assertTrue(created)
        self.assertTrue(snapshot["submitted"])
        self.assertEqual(len(snapshot["records"]), 2)
        states = {
            record.membership.member_id: record.present
            for record in AttendanceRecord.objects.select_related(
                "membership"
            )
        }
        self.assertEqual(
            states,
            {
                present.pk: True,
                absent.pk: False,
            },
        )
        self.assertEqual(
            set(
                AttendanceRecord.objects.values_list(
                    "membership_id",
                    flat=True,
                )
            ),
            {present_membership.pk, absent_membership.pk},
        )
        absent.refresh_from_db()
        self.assertEqual(absent.status, CellMemberStatus.INACTIVE)

    def test_special_meeting_date_is_allowed_and_future_date_is_rejected(self):
        special_date = self.meeting_date - timedelta(days=1)
        self.assertNotEqual(
            special_date.strftime("%A").lower(),
            self.group.meeting_day,
        )

        _, created = submit_cell_attendance(
            cell_group=self.group,
            meeting_date=special_date,
            present_member_ids=[],
            submitted_by=self.users[UserRole.AREA_LEADER],
        )
        self.assertTrue(created)

        with self.assertRaises(ValidationError) as error:
            submit_cell_attendance(
                cell_group=self.group,
                meeting_date=timezone.localdate() + timedelta(days=1),
                present_member_ids=[],
                submitted_by=self.users[UserRole.AREA_LEADER],
            )
        self.assertIn("meeting_date", error.exception.message_dict)
        self.assertEqual(AttendanceSubmission.objects.count(), 1)

    def test_missing_submission_is_distinct_from_an_explicit_absence(self):
        member, _ = self.create_member(
            self.group,
            "Member",
            started_at=self.meeting_at_value - timedelta(days=1),
        )
        missing = attendance_snapshot(
            cell_group=self.group,
            meeting_date=self.meeting_date,
        )

        self.assertFalse(missing["submitted"])
        self.assertIsNone(missing["records"][0]["present"])

        submitted, _ = submit_cell_attendance(
            cell_group=self.group,
            meeting_date=self.meeting_date,
            present_member_ids=[],
            submitted_by=self.users[UserRole.CELL_LEADER],
        )
        self.assertTrue(submitted["submitted"])
        self.assertEqual(submitted["records"][0]["member_id"], member.pk)
        self.assertFalse(submitted["records"][0]["present"])

    def test_correction_updates_complete_snapshot_without_duplicates(self):
        first, _ = self.create_member(
            self.group,
            "First Member",
            started_at=self.meeting_at_value - timedelta(days=1),
        )
        second, _ = self.create_member(
            self.group,
            "Second Member",
            started_at=self.meeting_at_value - timedelta(days=1),
        )
        _, created = submit_cell_attendance(
            cell_group=self.group,
            meeting_date=self.meeting_date,
            present_member_ids=[first.pk],
            submitted_by=self.users[UserRole.CELL_LEADER],
        )
        submission = AttendanceSubmission.objects.get()
        original_submitted_at = submission.first_submitted_at

        corrected, created_again = submit_cell_attendance(
            cell_group=self.group,
            meeting_date=self.meeting_date,
            present_member_ids=[second.pk],
            submitted_by=self.users[UserRole.AREA_LEADER],
        )

        self.assertTrue(created)
        self.assertFalse(created_again)
        self.assertEqual(AttendanceSubmission.objects.count(), 1)
        self.assertEqual(AttendanceRecord.objects.count(), 2)
        self.assertEqual(
            {
                record["member_id"]: record["present"]
                for record in corrected["records"]
            },
            {first.pk: False, second.pk: True},
        )
        submission.refresh_from_db()
        self.assertEqual(submission.first_submitted_at, original_submitted_at)
        self.assertEqual(
            submission.last_updated_by,
            self.users[UserRole.AREA_LEADER],
        )
        self.assertEqual(
            set(
                AttendanceRecord.objects.values_list(
                    "recorded_by_id",
                    flat=True,
                )
            ),
            {self.users[UserRole.AREA_LEADER].pk},
        )

    def test_correction_is_allowed_at_deadline_and_rejected_after_it(self):
        member, _ = self.create_member(
            self.group,
            "Member",
            started_at=self.meeting_at_value - timedelta(days=1),
        )
        submit_cell_attendance(
            cell_group=self.group,
            meeting_date=self.meeting_date,
            present_member_ids=[],
            submitted_by=self.users[UserRole.CELL_LEADER],
        )
        submission = AttendanceSubmission.objects.get()
        deadline = submission.correction_deadline

        corrected, created = submit_cell_attendance(
            cell_group=self.group,
            meeting_date=self.meeting_date,
            present_member_ids=[member.pk],
            submitted_by=self.users[UserRole.ADMIN],
            now=deadline,
        )
        self.assertFalse(created)
        self.assertTrue(corrected["records"][0]["present"])

        with self.assertRaises(ValidationError) as error:
            submit_cell_attendance(
                cell_group=self.group,
                meeting_date=self.meeting_date,
                present_member_ids=[],
                submitted_by=self.users[UserRole.ADMIN],
                now=deadline + timedelta(microseconds=1),
            )
        self.assertIn("meeting_date", error.exception.message_dict)
        self.assertTrue(AttendanceRecord.objects.get().present)

    def test_historical_roster_uses_membership_at_the_meeting_time(self):
        before, old_membership = self.create_member(
            self.group,
            "Transferred After Meeting",
            started_at=self.meeting_at_value - timedelta(days=5),
        )
        other_group = self.create_group(
            name="Hope Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        transfer_time = self.meeting_at_value + timedelta(hours=1)
        old_membership.ended_at = transfer_time
        old_membership.ended_reason = MembershipEndReason.TRANSFERRED
        old_membership.ended_by = self.users[UserRole.COORDINATOR]
        old_membership.save(
            update_fields=("ended_at", "ended_reason", "ended_by")
        )
        CellMembership.objects.create(
            member=before,
            cell_group=other_group,
            started_at=transfer_time,
        )
        joined_later, _ = self.create_member(
            self.group,
            "Joined Later",
            started_at=self.meeting_at_value + timedelta(hours=2),
        )

        snapshot, _ = submit_cell_attendance(
            cell_group=self.group,
            meeting_date=self.meeting_date,
            present_member_ids=[before.pk],
            submitted_by=self.users[UserRole.COORDINATOR],
        )

        self.assertEqual(
            {record["member_id"] for record in snapshot["records"]},
            {before.pk},
        )
        record = AttendanceRecord.objects.get()
        self.assertEqual(record.membership, old_membership)
        self.assertEqual(record.membership.cell_group, self.group)
        self.assertNotEqual(record.membership.member_id, joined_later.pk)

    def test_transfer_at_meeting_time_assigns_attendance_to_new_membership_only(self):
        member, old_membership = self.create_member(
            self.group,
            "Same-Time Transfer",
            started_at=self.meeting_at_value - timedelta(days=2),
        )
        other_group = self.create_group(
            name="Hope Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        old_membership.ended_at = self.meeting_at_value
        old_membership.ended_reason = MembershipEndReason.TRANSFERRED
        old_membership.ended_by = self.users[UserRole.ADMIN]
        old_membership.save(
            update_fields=("ended_at", "ended_reason", "ended_by")
        )
        new_membership = CellMembership.objects.create(
            member=member,
            cell_group=other_group,
            started_at=self.meeting_at_value,
        )

        old_snapshot = attendance_snapshot(
            cell_group=self.group,
            meeting_date=self.meeting_date,
        )
        new_snapshot = attendance_snapshot(
            cell_group=other_group,
            meeting_date=self.meeting_date,
        )

        self.assertEqual(old_snapshot["records"], [])
        self.assertEqual(
            new_snapshot["records"][0]["membership_id"],
            new_membership.pk,
        )

    def test_unknown_or_duplicate_present_members_are_rejected_atomically(self):
        member, _ = self.create_member(
            self.group,
            "Member",
            started_at=self.meeting_at_value - timedelta(days=1),
        )
        for present_ids in ([member.pk, member.pk], [999999]):
            with self.subTest(present_ids=present_ids):
                with self.assertRaises(ValidationError):
                    submit_cell_attendance(
                        cell_group=self.group,
                        meeting_date=self.meeting_date,
                        present_member_ids=present_ids,
                        submitted_by=self.users[UserRole.CELL_LEADER],
                    )
                self.assertFalse(AttendanceSubmission.objects.exists())
                self.assertFalse(AttendanceRecord.objects.exists())

    def test_record_rejects_cross_cell_membership_and_duplicate_rows(self):
        member, membership = self.create_member(
            self.group,
            "Member",
            started_at=self.meeting_at_value - timedelta(days=1),
        )
        other_group = self.create_group(
            name="Hope Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        submission = AttendanceSubmission.objects.create(
            cell_group=other_group,
            meeting_date=self.meeting_date,
            meeting_at=self.meeting_at_value,
            submitted_by=self.users[UserRole.ADMIN],
            last_updated_by=self.users[UserRole.ADMIN],
        )
        invalid = AttendanceRecord(
            submission=submission,
            membership=membership,
            present=True,
            recorded_by=self.users[UserRole.ADMIN],
        )
        with self.assertRaises(ValidationError) as error:
            invalid.full_clean()
        self.assertIn("membership", error.exception.message_dict)

        valid_submission = AttendanceSubmission.objects.create(
            cell_group=self.group,
            meeting_date=self.meeting_date,
            meeting_at=self.meeting_at_value,
            submitted_by=self.users[UserRole.ADMIN],
            last_updated_by=self.users[UserRole.ADMIN],
        )
        AttendanceRecord.objects.create(
            submission=valid_submission,
            membership=membership,
            present=True,
            recorded_by=self.users[UserRole.ADMIN],
        )
        with self.assertRaises(IntegrityError), transaction.atomic():
            AttendanceRecord.objects.create(
                submission=valid_submission,
                membership=membership,
                present=False,
                recorded_by=self.users[UserRole.ADMIN],
            )
        self.assertEqual(
            AttendanceRecord.objects.filter(
                membership__member=member,
            ).count(),
            1,
        )

        with self.assertRaises(IntegrityError), transaction.atomic():
            AttendanceSubmission.objects.create(
                cell_group=self.group,
                meeting_date=self.meeting_date,
                meeting_at=self.meeting_at_value,
                submitted_by=self.users[UserRole.ADMIN],
                last_updated_by=self.users[UserRole.ADMIN],
            )

    def test_record_failure_rolls_back_the_complete_submission(self):
        member, _ = self.create_member(
            self.group,
            "Member",
            started_at=self.meeting_at_value - timedelta(days=1),
        )

        with patch.object(
            AttendanceRecord,
            "save",
            side_effect=IntegrityError("forced attendance failure"),
        ), self.assertRaises(IntegrityError):
            submit_cell_attendance(
                cell_group=self.group,
                meeting_date=self.meeting_date,
                present_member_ids=[member.pk],
                submitted_by=self.users[UserRole.ADMIN],
            )

        self.assertFalse(AttendanceSubmission.objects.exists())
        self.assertFalse(AttendanceRecord.objects.exists())

    def test_correction_failure_rolls_back_every_record_change(self):
        first, _ = self.create_member(
            self.group,
            "First Member",
            started_at=self.meeting_at_value - timedelta(days=1),
        )
        second, _ = self.create_member(
            self.group,
            "Second Member",
            started_at=self.meeting_at_value - timedelta(days=1),
        )
        submit_cell_attendance(
            cell_group=self.group,
            meeting_date=self.meeting_date,
            present_member_ids=[first.pk],
            submitted_by=self.users[UserRole.CELL_LEADER],
        )
        original_save = AttendanceRecord.save
        call_count = 0

        def fail_on_second_save(record, *args, **kwargs):
            nonlocal call_count
            call_count += 1
            if call_count == 2:
                raise IntegrityError("forced correction failure")
            return original_save(record, *args, **kwargs)

        with patch.object(
            AttendanceRecord,
            "save",
            new=fail_on_second_save,
        ), self.assertRaises(IntegrityError):
            submit_cell_attendance(
                cell_group=self.group,
                meeting_date=self.meeting_date,
                present_member_ids=[second.pk],
                submitted_by=self.users[UserRole.COORDINATOR],
            )

        self.assertEqual(
            {
                record.membership.member_id: record.present
                for record in AttendanceRecord.objects.select_related(
                    "membership"
                )
            },
            {first.pk: True, second.pk: False},
        )

    def test_attendance_models_are_registered_in_admin(self):
        for model in (
            CellMember,
            CellMembership,
            AttendanceSubmission,
            AttendanceRecord,
        ):
            with self.subTest(model=model.__name__):
                self.assertIn(model, admin.site._registry)
                model_admin = admin.site._registry[model]
                self.assertFalse(model_admin.has_add_permission(request=None))
                self.assertFalse(model_admin.has_change_permission(request=None))
                self.assertFalse(model_admin.has_delete_permission(request=None))


class FirstTimerCellActivityAccessTests(AttendanceTestMixin, TestCase):
    def setUp(self):
        self.group = self.create_group()
        self.first_timer = create_first_timer(
            name="Ada Visitor",
            phone="08010000000",
            service_date=timezone.localdate() - timedelta(days=14),
        )
        self.member = create_first_timer_cell_member(
            cell_group=self.group,
            first_timer=self.first_timer,
        )

    def test_management_membership_and_current_cell_leaders_have_access(self):
        allowed_roles = (
            UserRole.ADMIN,
            UserRole.COORDINATOR,
            UserRole.MEMBERSHIP_LEAD,
            UserRole.AREA_LEADER,
            UserRole.CELL_LEADER,
        )
        for role in allowed_roles:
            with self.subTest(role=role):
                self.assertTrue(
                    can_view_first_timer_cell_activity(
                        self.users[role],
                        self.first_timer,
                    )
                )

        self.assertFalse(
            can_view_first_timer_cell_activity(
                self.users[UserRole.CALL_CENTRE_MEMBER],
                self.first_timer,
            )
        )
        self.assertFalse(
            can_view_first_timer_cell_activity(
                self.other_cell_leader,
                self.first_timer,
            )
        )

    def test_transfer_grants_new_leaders_full_history_and_revokes_old_scope(self):
        old_cell_leader = self.users[UserRole.CELL_LEADER]
        old_area_leader = self.users[UserRole.AREA_LEADER]
        old_membership = self.member.current_membership
        transferred_at = timezone.now()
        old_membership.ended_at = transferred_at
        old_membership.ended_reason = MembershipEndReason.TRANSFERRED
        old_membership.ended_by = self.users[UserRole.COORDINATOR]
        old_membership.save(
            update_fields=("ended_at", "ended_reason", "ended_by")
        )
        new_group = self.create_group(
            name="Hope Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        CellMembership.objects.create(
            member=self.member,
            cell_group=new_group,
            started_at=transferred_at,
        )

        self.assertFalse(
            can_view_first_timer_cell_activity(
                old_cell_leader,
                self.first_timer,
            )
        )
        self.assertFalse(
            can_view_first_timer_cell_activity(
                old_area_leader,
                self.first_timer,
            )
        )
        self.assertTrue(
            can_view_first_timer_cell_activity(
                self.other_cell_leader,
                self.first_timer,
            )
        )
        self.assertTrue(
            can_view_first_timer_cell_activity(
                self.other_area_leader,
                self.first_timer,
            )
        )

    def test_unlinked_first_timer_has_no_cell_activity_access(self):
        unlinked = create_first_timer(
            name="Unlinked Visitor",
            phone="08010000001",
            service_date=timezone.localdate(),
        )
        for role in (
            UserRole.ADMIN,
            UserRole.COORDINATOR,
            UserRole.MEMBERSHIP_LEAD,
        ):
            with self.subTest(role=role):
                self.assertFalse(
                    can_view_first_timer_cell_activity(
                        self.users[role],
                        unlinked,
                    )
                )


class AttendanceAPITests(AttendanceTestMixin, APITestCase):
    def setUp(self):
        self.group = self.create_group()
        self.meeting_date = timezone.localdate() - timedelta(days=2)
        self.meeting_at_value = self.meeting_at(
            self.group,
            self.meeting_date,
        )
        self.member, self.membership = self.create_member(
            self.group,
            "Ada Member",
            started_at=self.meeting_at_value - timedelta(days=10),
        )
        self.url = reverse("cellgroups:attendance", args=[self.group.pk])

    def test_get_distinguishes_missing_submission_and_submitted_absence(self):
        self.client.force_authenticate(self.users[UserRole.CELL_LEADER])
        missing = self.client.get(
            self.url,
            {"date": self.meeting_date.isoformat()},
        )

        self.assertEqual(missing.status_code, status.HTTP_200_OK)
        self.assertFalse(missing.data["submitted"])
        self.assertIsNone(missing.data["records"][0]["present"])

        submitted = self.client.post(
            self.url,
            {
                "meeting_date": self.meeting_date.isoformat(),
                "present_member_ids": [],
            },
            format="json",
        )
        loaded = self.client.get(
            self.url,
            {"date": self.meeting_date.isoformat()},
        )
        self.assertEqual(submitted.status_code, status.HTTP_201_CREATED)
        self.assertFalse(submitted.data["records"][0]["present"])
        self.assertEqual(loaded.status_code, status.HTTP_200_OK)
        self.assertTrue(loaded.data["submitted"])
        self.assertFalse(loaded.data["records"][0]["present"])
        self.assertTrue(loaded.data["is_editable"])
        self.assertIsNotNone(loaded.data["editable_until"])

    def test_scoped_roles_can_submit_and_correct_attendance(self):
        roles = (
            UserRole.ADMIN,
            UserRole.COORDINATOR,
            UserRole.AREA_LEADER,
            UserRole.CELL_LEADER,
        )
        for index, role in enumerate(roles):
            meeting_date = self.meeting_date - timedelta(days=index)
            meeting_at_value = self.meeting_at(self.group, meeting_date)
            CellMembership.objects.filter(pk=self.membership.pk).update(
                started_at=meeting_at_value - timedelta(days=10)
            )
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.post(
                    self.url,
                    {
                        "meeting_date": meeting_date.isoformat(),
                        "present_member_ids": [self.member.pk],
                    },
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        self.client.force_authenticate(self.users[UserRole.COORDINATOR])
        corrected = self.client.post(
            self.url,
            {
                "meeting_date": self.meeting_date.isoformat(),
                "present_member_ids": [],
            },
            format="json",
        )
        self.assertEqual(corrected.status_code, status.HTTP_200_OK)
        self.assertFalse(corrected.data["records"][0]["present"])

    def test_non_ministry_and_out_of_scope_roles_are_forbidden(self):
        for role in (
            UserRole.MEMBERSHIP_LEAD,
            UserRole.CALL_CENTRE_MEMBER,
        ):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                self.assertEqual(
                    self.client.get(
                        self.url,
                        {"date": self.meeting_date.isoformat()},
                    ).status_code,
                    status.HTTP_403_FORBIDDEN,
                )
                self.assertEqual(
                    self.client.post(
                        self.url,
                        {
                            "meeting_date": self.meeting_date.isoformat(),
                            "present_member_ids": [],
                        },
                        format="json",
                    ).status_code,
                    status.HTTP_403_FORBIDDEN,
                )

        outside = self.create_group(
            name="Outside Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        outside_url = reverse("cellgroups:attendance", args=[outside.pk])
        for role in (UserRole.CELL_LEADER, UserRole.AREA_LEADER):
            with self.subTest(outside_role=role):
                self.client.force_authenticate(self.users[role])
                self.assertEqual(
                    self.client.post(
                        outside_url,
                        {
                            "meeting_date": self.meeting_date.isoformat(),
                            "present_member_ids": [],
                        },
                        format="json",
                    ).status_code,
                    status.HTTP_403_FORBIDDEN,
                )

        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.get(
                self.url,
                {"date": self.meeting_date.isoformat()},
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_future_unknown_duplicate_and_undeclared_inputs_are_rejected(self):
        self.client.force_authenticate(self.users[UserRole.ADMIN])
        invalid_payloads = (
            {
                "meeting_date": (
                    timezone.localdate() + timedelta(days=1)
                ).isoformat(),
                "present_member_ids": [],
            },
            {
                "meeting_date": self.meeting_date.isoformat(),
                "present_member_ids": [999999],
            },
            {
                "meeting_date": self.meeting_date.isoformat(),
                "present_member_ids": [self.member.pk, self.member.pk],
            },
            {
                "meeting_date": self.meeting_date.isoformat(),
                "present_member_ids": [],
                "recorded_by": self.users[UserRole.ADMIN].pk,
            },
        )
        for payload in invalid_payloads:
            with self.subTest(payload=payload):
                response = self.client.post(self.url, payload, format="json")
                self.assertEqual(
                    response.status_code,
                    status.HTTP_400_BAD_REQUEST,
                )
        self.assertFalse(AttendanceSubmission.objects.exists())

    def test_get_requires_one_valid_date_and_rejects_future_dates(self):
        self.client.force_authenticate(self.users[UserRole.ADMIN])
        for query in (
            {},
            {"date": "not-a-date"},
            {
                "date": (
                    timezone.localdate() + timedelta(days=1)
                ).isoformat()
            },
            {
                "date": self.meeting_date.isoformat(),
                "unexpected": "value",
            },
        ):
            with self.subTest(query=query):
                self.assertEqual(
                    self.client.get(self.url, query).status_code,
                    status.HTTP_400_BAD_REQUEST,
                )

    def test_api_rejects_correction_after_seven_days_even_for_admin(self):
        self.client.force_authenticate(self.users[UserRole.CELL_LEADER])
        created = self.client.post(
            self.url,
            {
                "meeting_date": self.meeting_date.isoformat(),
                "present_member_ids": [self.member.pk],
            },
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        locked_at = timezone.now() - timedelta(days=7, seconds=1)
        AttendanceSubmission.objects.filter(
            cell_group=self.group,
            meeting_date=self.meeting_date,
        ).update(first_submitted_at=locked_at)

        self.client.force_authenticate(self.users[UserRole.ADMIN])
        correction = self.client.post(
            self.url,
            {
                "meeting_date": self.meeting_date.isoformat(),
                "present_member_ids": [],
            },
            format="json",
        )

        self.assertEqual(correction.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("meeting_date", correction.data)
        self.assertTrue(AttendanceRecord.objects.get().present)
