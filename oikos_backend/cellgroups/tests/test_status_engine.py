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
from cellgroups.models import (
    AttendanceRecord,
    AttendanceSubmission,
    CellMembership,
    CellMemberStatus,
    MeetingDay,
    MemberStatusTransition,
    MemberStatusTransitionSource,
    MembershipEndReason,
)
from cellgroups.services import (
    attendance_snapshot,
    change_member_status_manually,
    create_cell_group,
    create_existing_cell_member,
    submit_cell_attendance,
)


class StatusEngineTestMixin:
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.admin_user = User.objects.create_superuser(
            username="status-admin",
            email="status-admin@example.org",
            password=None,
        )
        cls.coordinator = User.objects.create_user(
            username="status-coordinator",
            email="status-coordinator@example.org",
            password=None,
            role=UserRole.COORDINATOR,
        )
        cls.cell_leader = User.objects.create_user(
            username="status-cell",
            email="status-cell@example.org",
            password=None,
            role=UserRole.CELL_LEADER,
        )
        cls.area_leader = User.objects.create_user(
            username="status-area",
            email="status-area@example.org",
            password=None,
            role=UserRole.AREA_LEADER,
        )
        cls.other_cell_leader = User.objects.create_user(
            username="status-other-cell",
            email="status-other-cell@example.org",
            password=None,
            role=UserRole.CELL_LEADER,
        )
        cls.other_area_leader = User.objects.create_user(
            username="status-other-area",
            email="status-other-area@example.org",
            password=None,
            role=UserRole.AREA_LEADER,
        )

    def create_group(self, **overrides):
        values = {
            "name": "Grace Cell",
            "leader": self.cell_leader,
            "area_leader": self.area_leader,
            "meeting_day": MeetingDay.SATURDAY,
            "meeting_time": time(17, 0),
            "location": "1 Oikos Way",
            "capacity": 20,
        }
        values.update(overrides)
        return create_cell_group(**values)

    @staticmethod
    def meeting_at(cell_group, meeting_date):
        return timezone.make_aware(
            datetime.combine(meeting_date, cell_group.meeting_time),
            timezone.get_current_timezone(),
        )

    def create_member(self, cell_group, name="Ada Member", *, before_date=None):
        member = create_existing_cell_member(
            cell_group=cell_group,
            name=name,
        )
        before_date = before_date or timezone.localdate() - timedelta(days=30)
        started_at = self.meeting_at(cell_group, before_date) - timedelta(days=1)
        CellMembership.objects.filter(pk=member.current_membership.pk).update(
            started_at=started_at
        )
        return member

    def submit_sequence(
        self,
        *,
        cell_group,
        member,
        states,
        start_date,
        submitted_by=None,
    ):
        submitted_by = submitted_by or self.cell_leader
        for offset, present in enumerate(states):
            submit_cell_attendance(
                cell_group=cell_group,
                meeting_date=start_date + timedelta(days=offset),
                present_member_ids=[member.pk] if present else [],
                submitted_by=submitted_by,
            )
        member.refresh_from_db()
        return member


class MemberStatusEngineTests(StatusEngineTestMixin, TestCase):
    def test_exact_consecutive_absence_thresholds(self):
        expected_statuses = {
            0: CellMemberStatus.ACTIVE,
            1: CellMemberStatus.ACTIVE,
            2: CellMemberStatus.ACTIVE,
            3: CellMemberStatus.AT_RISK,
            4: CellMemberStatus.AT_RISK,
            5: CellMemberStatus.AT_RISK,
            6: CellMemberStatus.CRITICAL,
            7: CellMemberStatus.CRITICAL,
        }
        start_date = timezone.localdate() - timedelta(days=14)

        for absence_count, expected in expected_statuses.items():
            with self.subTest(absence_count=absence_count):
                group = self.create_group(name=f"Threshold Cell {absence_count}")
                member = self.create_member(
                    group,
                    name=f"Threshold Member {absence_count}",
                    before_date=start_date,
                )
                self.submit_sequence(
                    cell_group=group,
                    member=member,
                    states=[False] * absence_count,
                    start_date=start_date,
                )

                self.assertEqual(member.status, expected)
                transitions = list(
                    member.status_transitions.values_list(
                        "new_status",
                        flat=True,
                    )
                )
                expected_transitions = []
                if absence_count >= 3:
                    expected_transitions.append(CellMemberStatus.AT_RISK)
                if absence_count >= 6:
                    expected_transitions.append(CellMemberStatus.CRITICAL)
                self.assertEqual(transitions, expected_transitions)

    def test_presence_resets_critical_member_to_active(self):
        group = self.create_group()
        start_date = timezone.localdate() - timedelta(days=10)
        member = self.create_member(group, before_date=start_date)

        self.submit_sequence(
            cell_group=group,
            member=member,
            states=[False] * 6 + [True],
            start_date=start_date,
        )

        self.assertEqual(member.status, CellMemberStatus.ACTIVE)
        self.assertEqual(
            list(
                member.status_transitions.values_list(
                    "new_status",
                    flat=True,
                )
            ),
            [
                CellMemberStatus.AT_RISK,
                CellMemberStatus.CRITICAL,
                CellMemberStatus.ACTIVE,
            ],
        )

    def test_missing_submission_does_not_advance_the_absence_streak(self):
        group = self.create_group()
        first_date = timezone.localdate() - timedelta(days=8)
        member = self.create_member(group, before_date=first_date)
        submit_cell_attendance(
            cell_group=group,
            meeting_date=first_date,
            present_member_ids=[],
            submitted_by=self.cell_leader,
        )
        missing = attendance_snapshot(
            cell_group=group,
            meeting_date=first_date + timedelta(days=1),
        )
        submit_cell_attendance(
            cell_group=group,
            meeting_date=first_date + timedelta(days=2),
            present_member_ids=[],
            submitted_by=self.cell_leader,
        )
        member.refresh_from_db()

        self.assertFalse(missing["submitted"])
        self.assertEqual(member.status, CellMemberStatus.ACTIVE)
        self.assertEqual(
            AttendanceRecord.objects.filter(membership__member=member).count(),
            2,
        )

        submit_cell_attendance(
            cell_group=group,
            meeting_date=first_date + timedelta(days=4),
            present_member_ids=[],
            submitted_by=self.cell_leader,
        )
        member.refresh_from_db()
        self.assertEqual(member.status, CellMemberStatus.AT_RISK)

    def test_backdated_submission_and_correction_recompute_chronologically(self):
        group = self.create_group()
        start_date = timezone.localdate() - timedelta(days=5)
        member = self.create_member(
            group,
            before_date=start_date - timedelta(days=2),
        )
        self.submit_sequence(
            cell_group=group,
            member=member,
            states=[False, False, False],
            start_date=start_date,
        )
        self.assertEqual(member.status, CellMemberStatus.AT_RISK)

        submit_cell_attendance(
            cell_group=group,
            meeting_date=start_date - timedelta(days=1),
            present_member_ids=[member.pk],
            submitted_by=self.coordinator,
        )
        member.refresh_from_db()
        self.assertEqual(member.status, CellMemberStatus.AT_RISK)

        submit_cell_attendance(
            cell_group=group,
            meeting_date=start_date + timedelta(days=2),
            present_member_ids=[member.pk],
            submitted_by=self.coordinator,
        )
        member.refresh_from_db()
        self.assertEqual(member.status, CellMemberStatus.ACTIVE)
        self.assertEqual(
            list(
                member.status_transitions.values_list(
                    "new_status",
                    flat=True,
                )
            ),
            [CellMemberStatus.AT_RISK, CellMemberStatus.ACTIVE],
        )

    def test_absence_streak_continues_across_cell_transfer(self):
        old_group = self.create_group(name="Old Cell")
        new_group = self.create_group(
            name="New Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        first_date = timezone.localdate() - timedelta(days=7)
        member = self.create_member(old_group, before_date=first_date)
        self.submit_sequence(
            cell_group=old_group,
            member=member,
            states=[False, False],
            start_date=first_date,
        )
        old_membership = member.current_membership
        transfer_at = self.meeting_at(
            old_group,
            first_date + timedelta(days=2),
        ) - timedelta(hours=1)
        old_membership.ended_at = transfer_at
        old_membership.ended_reason = MembershipEndReason.TRANSFERRED
        old_membership.ended_by = self.coordinator
        old_membership.save(
            update_fields=("ended_at", "ended_reason", "ended_by")
        )
        CellMembership.objects.create(
            member=member,
            cell_group=new_group,
            started_at=transfer_at,
        )

        submit_cell_attendance(
            cell_group=new_group,
            meeting_date=first_date + timedelta(days=2),
            present_member_ids=[],
            submitted_by=self.other_cell_leader,
        )
        member.refresh_from_db()

        self.assertEqual(member.status, CellMemberStatus.AT_RISK)
        self.assertEqual(
            set(
                AttendanceRecord.objects.filter(
                    membership__member=member
                ).values_list("membership__cell_group_id", flat=True)
            ),
            {old_group.pk, new_group.pk},
        )

    def test_inactive_attendance_is_stored_but_suppressed(self):
        group = self.create_group()
        start_date = timezone.localdate() - timedelta(days=10)
        member = self.create_member(group, before_date=start_date)
        member, transition = change_member_status_manually(
            member=member,
            new_status=CellMemberStatus.INACTIVE,
            changed_by=self.cell_leader,
        )

        self.submit_sequence(
            cell_group=group,
            member=member,
            states=[False] * 6,
            start_date=start_date,
        )

        self.assertEqual(member.status, CellMemberStatus.INACTIVE)
        self.assertEqual(
            AttendanceRecord.objects.filter(membership__member=member).count(),
            6,
        )
        self.assertEqual(member.status_transitions.count(), 1)
        self.assertEqual(transition.source, MemberStatusTransitionSource.MANUAL)

    def test_reactivation_starts_a_fresh_post_reactivation_streak(self):
        group = self.create_group()
        start_date = timezone.localdate() - timedelta(days=12)
        member = self.create_member(group, before_date=start_date)
        member, _ = change_member_status_manually(
            member=member,
            new_status=CellMemberStatus.INACTIVE,
            changed_by=self.cell_leader,
            changed_at=self.meeting_at(group, start_date) - timedelta(hours=1),
        )
        self.submit_sequence(
            cell_group=group,
            member=member,
            states=[False, False, False],
            start_date=start_date,
        )
        reactivated_at = self.meeting_at(
            group,
            start_date + timedelta(days=3),
        ) - timedelta(hours=1)
        member, _ = change_member_status_manually(
            member=member,
            new_status=CellMemberStatus.ACTIVE,
            changed_by=self.area_leader,
            changed_at=reactivated_at,
        )

        self.submit_sequence(
            cell_group=group,
            member=member,
            states=[False, False],
            start_date=start_date + timedelta(days=3),
        )
        self.assertEqual(member.status, CellMemberStatus.ACTIVE)

        self.submit_sequence(
            cell_group=group,
            member=member,
            states=[False],
            start_date=start_date + timedelta(days=5),
        )
        self.assertEqual(member.status, CellMemberStatus.AT_RISK)
        self.assertEqual(
            list(
                member.status_transitions.values_list(
                    "new_status",
                    flat=True,
                )
            ),
            [
                CellMemberStatus.INACTIVE,
                CellMemberStatus.ACTIVE,
                CellMemberStatus.AT_RISK,
            ],
        )

    def test_manual_changes_are_audited_and_unchanged_status_is_idempotent(self):
        group = self.create_group()
        member = self.create_member(group)

        inactive_member, inactive_transition = change_member_status_manually(
            member=member,
            new_status=CellMemberStatus.INACTIVE,
            changed_by=self.cell_leader,
        )
        _, duplicate_transition = change_member_status_manually(
            member=inactive_member,
            new_status=CellMemberStatus.INACTIVE,
            changed_by=self.area_leader,
        )
        active_member, active_transition = change_member_status_manually(
            member=inactive_member,
            new_status=CellMemberStatus.ACTIVE,
            changed_by=self.area_leader,
        )

        self.assertIsNone(duplicate_transition)
        self.assertEqual(active_member.status, CellMemberStatus.ACTIVE)
        self.assertEqual(inactive_transition.changed_by, self.cell_leader)
        self.assertEqual(active_transition.changed_by, self.area_leader)
        self.assertEqual(
            list(
                member.status_transitions.values_list(
                    "old_status",
                    "new_status",
                    "source",
                )
            ),
            [
                (
                    CellMemberStatus.ACTIVE,
                    CellMemberStatus.INACTIVE,
                    MemberStatusTransitionSource.MANUAL,
                ),
                (
                    CellMemberStatus.INACTIVE,
                    CellMemberStatus.ACTIVE,
                    MemberStatusTransitionSource.MANUAL,
                ),
            ],
        )

    def test_transition_failure_rolls_back_attendance_and_status(self):
        group = self.create_group()
        start_date = timezone.localdate() - timedelta(days=5)
        member = self.create_member(group, before_date=start_date)
        self.submit_sequence(
            cell_group=group,
            member=member,
            states=[False, False],
            start_date=start_date,
        )
        original_submission_count = AttendanceSubmission.objects.count()
        original_record_count = AttendanceRecord.objects.count()

        with patch.object(
            MemberStatusTransition,
            "save",
            side_effect=IntegrityError("forced transition failure"),
        ), self.assertRaises(IntegrityError):
            submit_cell_attendance(
                cell_group=group,
                meeting_date=start_date + timedelta(days=2),
                present_member_ids=[],
                submitted_by=self.cell_leader,
            )

        member.refresh_from_db()
        self.assertEqual(member.status, CellMemberStatus.ACTIVE)
        self.assertEqual(
            AttendanceSubmission.objects.count(),
            original_submission_count,
        )
        self.assertEqual(AttendanceRecord.objects.count(), original_record_count)
        self.assertFalse(
            AttendanceSubmission.objects.filter(
                cell_group=group,
                meeting_date=start_date + timedelta(days=2),
            ).exists()
        )

    def test_transition_model_constraints_and_admin_registration(self):
        group = self.create_group()
        member = self.create_member(group)
        invalid = MemberStatusTransition(
            member=member,
            old_status=CellMemberStatus.ACTIVE,
            new_status=CellMemberStatus.ACTIVE,
            source=MemberStatusTransitionSource.MANUAL,
            changed_by=self.cell_leader,
        )
        with self.assertRaises(ValidationError):
            invalid.full_clean()

        with self.assertRaises(IntegrityError), transaction.atomic():
            MemberStatusTransition.objects.create(
                member=member,
                old_status=CellMemberStatus.ACTIVE,
                new_status=CellMemberStatus.ACTIVE,
                source=MemberStatusTransitionSource.MANUAL,
                changed_by=self.cell_leader,
            )
        self.assertIn(MemberStatusTransition, admin.site._registry)


class MemberStatusAPIIntegrationTests(StatusEngineTestMixin, APITestCase):
    def setUp(self):
        self.group = self.create_group()
        self.start_date = timezone.localdate() - timedelta(days=5)
        self.member = self.create_member(
            self.group,
            before_date=self.start_date,
        )
        self.attendance_url = reverse(
            "cellgroups:attendance",
            args=[self.group.pk],
        )
        self.status_url = reverse(
            "cellmembers:status",
            args=[self.member.pk],
        )

    def test_attendance_response_contains_the_recomputed_member_status(self):
        self.client.force_authenticate(self.cell_leader)
        for offset in range(3):
            response = self.client.post(
                self.attendance_url,
                {
                    "meeting_date": (
                        self.start_date + timedelta(days=offset)
                    ).isoformat(),
                    "present_member_ids": [],
                },
                format="json",
            )
            self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        self.assertEqual(
            response.data["records"][0]["member_status"],
            CellMemberStatus.AT_RISK,
        )
        self.member.refresh_from_db()
        self.assertEqual(self.member.status, CellMemberStatus.AT_RISK)

    def test_manual_status_endpoint_creates_ordered_transition_history(self):
        self.client.force_authenticate(self.area_leader)
        inactive = self.client.patch(
            self.status_url,
            {"status": CellMemberStatus.INACTIVE},
            format="json",
        )
        unchanged = self.client.patch(
            self.status_url,
            {"status": CellMemberStatus.INACTIVE},
            format="json",
        )
        active = self.client.patch(
            self.status_url,
            {"status": CellMemberStatus.ACTIVE},
            format="json",
        )

        self.assertEqual(inactive.status_code, status.HTTP_200_OK)
        self.assertEqual(unchanged.status_code, status.HTTP_200_OK)
        self.assertEqual(active.status_code, status.HTTP_200_OK)
        self.assertEqual(
            list(
                self.member.status_transitions.values_list(
                    "old_status",
                    "new_status",
                    "changed_by_id",
                )
            ),
            [
                (
                    CellMemberStatus.ACTIVE,
                    CellMemberStatus.INACTIVE,
                    self.area_leader.pk,
                ),
                (
                    CellMemberStatus.INACTIVE,
                    CellMemberStatus.ACTIVE,
                    self.area_leader.pk,
                ),
            ],
        )
