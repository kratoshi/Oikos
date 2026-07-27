from datetime import datetime, time, timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.roles import UserRole
from cellgroups.models import CellMembership, MeetingDay
from cellgroups.services import (
    create_cell_group,
    create_existing_cell_member,
    create_first_timer_cell_member,
    submit_cell_attendance,
    transfer_members_to_cell,
)
from firsttimers.services import create_first_timer


class FirstTimerRetentionTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.admin_user = User.objects.create_superuser(
            username="retention-admin",
            email="retention-admin@example.org",
            password=None,
        )
        cls.cell_leader = User.objects.create_user(
            username="retention-cell",
            email="retention-cell@example.org",
            password=None,
            role=UserRole.CELL_LEADER,
        )
        cls.area_leader = User.objects.create_user(
            username="retention-area",
            email="retention-area@example.org",
            password=None,
            role=UserRole.AREA_LEADER,
        )
        cls.other_cell_leader = User.objects.create_user(
            username="retention-other-cell",
            email="retention-other-cell@example.org",
            password=None,
            role=UserRole.CELL_LEADER,
        )
        cls.other_area_leader = User.objects.create_user(
            username="retention-other-area",
            email="retention-other-area@example.org",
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

    def create_first_timer_member(self, group):
        first_timer = create_first_timer(
            name="Ada Visitor",
            phone="08010000000",
            service_date=timezone.localdate() - timedelta(days=30),
        )
        member = create_first_timer_cell_member(
            cell_group=group,
            first_timer=first_timer,
        )
        started_at = timezone.make_aware(
            datetime.combine(
                timezone.localdate() - timedelta(days=20),
                group.meeting_time,
            ),
            timezone.get_current_timezone(),
        )
        CellMembership.objects.filter(
            pk=member.current_membership.pk
        ).update(started_at=started_at)
        return first_timer, member

    def submit_states(self, group, member, states, *, start_offset=-10):
        for offset, present in enumerate(states):
            submit_cell_attendance(
                cell_group=group,
                meeting_date=timezone.localdate()
                + timedelta(days=start_offset + offset),
                present_member_ids=[member.pk] if present else [],
                submitted_by=group.leader,
            )

    def test_exact_two_of_first_four_marks_assignment_retained(self):
        group = self.create_group()
        _, member = self.create_first_timer_member(group)

        self.submit_states(group, member, [True, False, True])
        membership = CellMembership.objects.get(pk=member.current_membership.pk)
        self.assertFalse(membership.is_retained)

        self.submit_states(
            group,
            member,
            [False],
            start_offset=-7,
        )
        membership.refresh_from_db()
        self.assertTrue(membership.is_retained)
        self.assertIsNotNone(membership.retained_at)

        self.client.force_authenticate(self.cell_leader)
        activity = self.client.get(
            reverse("cellmembers:activity", args=[member.pk])
        )
        self.assertEqual(activity.status_code, status.HTTP_200_OK)
        self.assertTrue(activity.data["is_retained"])
        self.assertIsNotNone(activity.data["retained_at"])
        self.assertTrue(
            activity.data["current_membership"]["is_retained"]
        )

    def test_retention_uses_later_rolling_window_and_requires_two_presences(self):
        group = self.create_group()
        _, member = self.create_first_timer_member(group)

        self.submit_states(
            group,
            member,
            [True, False, False, False, True],
        )
        membership = CellMembership.objects.get(pk=member.current_membership.pk)
        self.assertFalse(membership.is_retained)

        self.submit_states(group, member, [True], start_offset=-5)
        membership.refresh_from_db()
        self.assertTrue(membership.is_retained)

    def test_retention_is_permanent_after_attendance_correction(self):
        group = self.create_group()
        _, member = self.create_first_timer_member(group)
        start_date = timezone.localdate() - timedelta(days=8)
        self.submit_states(
            group,
            member,
            [True, True, False, False],
            start_offset=-8,
        )
        membership = CellMembership.objects.get(pk=member.current_membership.pk)
        retained_at = membership.retained_at

        submit_cell_attendance(
            cell_group=group,
            meeting_date=start_date,
            present_member_ids=[],
            submitted_by=self.admin_user,
        )

        membership.refresh_from_db()
        self.assertTrue(membership.is_retained)
        self.assertEqual(membership.retained_at, retained_at)

    def test_transfer_starts_a_fresh_retention_epoch(self):
        old_group = self.create_group()
        _, member = self.create_first_timer_member(old_group)
        self.submit_states(
            old_group,
            member,
            [True, True, False, False],
        )
        old_membership = CellMembership.objects.get(
            pk=member.current_membership.pk
        )
        self.assertTrue(old_membership.is_retained)

        new_group = self.create_group(
            name="Hope Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        transfer_members_to_cell(
            members=[member],
            target_cell=new_group,
            transferred_by=self.admin_user,
        )

        old_membership.refresh_from_db()
        member.refresh_from_db()
        new_membership = member.current_membership
        self.assertTrue(old_membership.is_retained)
        self.assertFalse(new_membership.is_retained)
        self.assertIsNone(new_membership.retained_at)

    def test_existing_members_never_receive_first_timer_retention_state(self):
        group = self.create_group()
        member = create_existing_cell_member(
            cell_group=group,
            name="Existing Member",
        )
        CellMembership.objects.filter(
            pk=member.current_membership.pk
        ).update(
            started_at=timezone.now() - timedelta(days=20)
        )

        self.submit_states(
            group,
            member,
            [True, True, True, True],
        )

        membership = CellMembership.objects.get(pk=member.current_membership.pk)
        self.assertFalse(membership.is_retained)
        self.assertIsNone(membership.retained_at)
