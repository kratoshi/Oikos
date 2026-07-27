from datetime import date, time
from unittest import skipUnless
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase

from accounts.roles import UserRole
from cellgroups.models import CellMember, CellMembership, MeetingDay
from cellgroups.services import (
    assign_first_timer_to_cell,
    create_cell_group,
    create_existing_cell_member,
    integrate_first_timer,
    transfer_members_to_cell,
)
from firsttimers.services import create_first_timer
from followup.models import FollowUpStage


class AssignmentAtomicityTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.membership_lead = User.objects.create_user(
            username="atomic-membership",
            email="atomic-membership@example.org",
            password=None,
            role=UserRole.MEMBERSHIP_LEAD,
        )
        cls.area_leader = User.objects.create_user(
            username="atomic-area",
            email="atomic-area@example.org",
            password=None,
            role=UserRole.AREA_LEADER,
        )
        cls.cell_leader = User.objects.create_user(
            username="atomic-cell",
            email="atomic-cell@example.org",
            password=None,
            role=UserRole.CELL_LEADER,
        )

    def test_assignment_rolls_back_member_membership_and_stage_on_failure(self):
        group = create_cell_group(
            name="Atomic Cell",
            leader=self.cell_leader,
            area_leader=self.area_leader,
            meeting_day=MeetingDay.SATURDAY,
            meeting_time=time(17, 0),
            location="1 Oikos Way",
        )
        first_timer = create_first_timer(
            name="Atomic Visitor",
            phone="08012345678",
            service_date=date(2026, 7, 19),
        )

        with patch(
            "cellgroups.services._create_assignment_emails",
            side_effect=RuntimeError("outbox unavailable"),
        ):
            with self.assertRaisesMessage(RuntimeError, "outbox unavailable"):
                assign_first_timer_to_cell(
                    first_timer=first_timer,
                    cell_group=group,
                    assigned_by=self.membership_lead,
                )

        first_timer.follow_up.refresh_from_db()
        self.assertEqual(first_timer.follow_up.stage, FollowUpStage.NEW)
        self.assertEqual(CellMember.objects.count(), 0)
        self.assertEqual(CellMembership.objects.count(), 0)

    @skipUnless(
        connection.vendor == "postgresql",
        "This regression covers PostgreSQL row-lock behavior.",
    )
    def test_assignment_and_integration_use_postgresql_safe_row_locks(self):
        group = create_cell_group(
            name="PostgreSQL Lock Cell",
            leader=self.cell_leader,
            area_leader=self.area_leader,
            meeting_day=MeetingDay.SATURDAY,
            meeting_time=time(17, 0),
            location="1 Oikos Way",
        )
        first_timer = create_first_timer(
            name="PostgreSQL Lock Visitor",
            phone="08012345679",
            service_date=date(2026, 7, 19),
        )

        result = assign_first_timer_to_cell(
            first_timer=first_timer,
            cell_group=group,
            assigned_by=self.membership_lead,
        )
        integrated = integrate_first_timer(
            first_timer=first_timer,
            integrated_by=self.membership_lead,
        )

        self.assertTrue(result["assigned"])
        self.assertEqual(result["member"].current_cell, group)
        integrated.follow_up.refresh_from_db()
        self.assertEqual(integrated.follow_up.stage, FollowUpStage.INTEGRATED)

    def test_bulk_transfer_rolls_back_every_member_on_partial_failure(self):
        source = create_cell_group(
            name="Source Cell",
            leader=self.cell_leader,
            area_leader=self.area_leader,
            meeting_day=MeetingDay.SATURDAY,
            meeting_time=time(17, 0),
            location="1 Oikos Way",
        )
        target = create_cell_group(
            name="Target Cell",
            leader=self.cell_leader,
            area_leader=self.area_leader,
            meeting_day=MeetingDay.SUNDAY,
            meeting_time=time(16, 0),
            location="2 Oikos Way",
        )
        first = create_existing_cell_member(
            cell_group=source,
            name="First Member",
        )
        second = create_existing_cell_member(
            cell_group=source,
            name="Second Member",
        )
        original_save = CellMembership.save

        def fail_second_target(instance, *args, **kwargs):
            if (
                instance.pk is None
                and instance.cell_group_id == target.pk
                and instance.member_id == second.pk
            ):
                raise RuntimeError("second transfer unavailable")
            return original_save(instance, *args, **kwargs)

        with patch.object(CellMembership, "save", new=fail_second_target):
            with self.assertRaisesMessage(
                RuntimeError,
                "second transfer unavailable",
            ):
                transfer_members_to_cell(
                    members=[first, second],
                    target_cell=target,
                    transferred_by=self.area_leader,
                )

        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(first.current_cell, source)
        self.assertEqual(second.current_cell, source)
        self.assertEqual(CellMembership.objects.count(), 2)
