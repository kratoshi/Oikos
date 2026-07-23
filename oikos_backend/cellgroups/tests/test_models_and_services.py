from datetime import date, time, timedelta
from unittest.mock import patch

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from accounts.roles import UserRole
from cellgroups.models import (
    AssignmentEmail,
    CellGroup,
    CellMember,
    CellMembership,
    CellMemberSource,
    CellMemberStatus,
    MeetingDay,
    MembershipEndReason,
)
from cellgroups.services import (
    assign_cell_group_area_leader,
    assign_cell_group_leader,
    create_cell_group,
    create_existing_cell_member,
    create_first_timer_cell_member,
    first_timer_has_active_cell_membership,
)
from firsttimers.services import create_first_timer
from followup.models import FollowUpStage


class CellGroupTestMixin:
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.cell_leader = User.objects.create_user(
            username="cell-leader",
            email="cell-leader@example.org",
            password=None,
            role=UserRole.CELL_LEADER,
        )
        cls.other_cell_leader = User.objects.create_user(
            username="other-cell-leader",
            email="other-cell-leader@example.org",
            password=None,
            role=UserRole.CELL_LEADER,
        )
        cls.area_leader = User.objects.create_user(
            username="area-leader",
            email="area-leader@example.org",
            password=None,
            role=UserRole.AREA_LEADER,
        )
        cls.other_area_leader = User.objects.create_user(
            username="other-area-leader",
            email="other-area-leader@example.org",
            password=None,
            role=UserRole.AREA_LEADER,
        )
        cls.membership_lead = User.objects.create_user(
            username="membership-lead",
            email="membership-lead@example.org",
            password=None,
            role=UserRole.MEMBERSHIP_LEAD,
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
    def create_first_timer(**overrides):
        values = {
            "name": "Ada Visitor",
            "phone": "08012345678",
            "service_date": date(2026, 7, 19),
        }
        values.update(overrides)
        return create_first_timer(**values)


class CellGroupModelAndServiceTests(CellGroupTestMixin, TestCase):
    def test_create_cell_group_normalizes_values_and_stores_schedule(self):
        group = self.create_group(
            name="  Grace Cell  ",
            location="  1 Oikos Way  ",
        )

        self.assertEqual(group.name, "Grace Cell")
        self.assertEqual(group.location, "1 Oikos Way")
        self.assertEqual(group.meeting_day, MeetingDay.SATURDAY)
        self.assertEqual(group.capacity, 20)

    def test_cell_and_area_leaders_can_each_hold_multiple_cells(self):
        first = self.create_group(name="Grace Cell")
        second = self.create_group(name="Hope Cell")

        self.assertEqual(
            set(self.cell_leader.led_cell_groups.all()),
            {first, second},
        )
        self.assertEqual(
            set(self.area_leader.supervised_cell_groups.all()),
            {first, second},
        )

    def test_cell_group_requires_a_leader(self):
        group = CellGroup(
            name="Leaderless Cell",
            area_leader=self.area_leader,
            meeting_day=MeetingDay.WEDNESDAY,
            meeting_time=time(18, 0),
            location="1 Oikos Way",
        )

        with self.assertRaises(ValidationError) as error:
            group.full_clean()

        self.assertIn("leader", error.exception.message_dict)
        with self.assertRaises(IntegrityError), transaction.atomic():
            CellGroup.objects.create(
                name="Leaderless Cell",
                area_leader=self.area_leader,
                meeting_day=MeetingDay.WEDNESDAY,
                meeting_time=time(18, 0),
                location="1 Oikos Way",
            )

    def test_area_leader_can_lead_only_a_cell_they_supervise(self):
        valid = self.create_group(
            name="Area Leader Cell",
            leader=self.area_leader,
            area_leader=self.area_leader,
        )
        invalid = CellGroup(
            name="Invalid Area Cell",
            leader=self.area_leader,
            area_leader=self.other_area_leader,
            meeting_day=MeetingDay.SUNDAY,
            meeting_time=time(16, 0),
            location="2 Oikos Way",
        )

        valid.full_clean()
        with self.assertRaises(ValidationError) as error:
            invalid.full_clean()

        self.assertIn("leader", error.exception.message_dict)

    def test_leadership_fields_reject_users_with_ineligible_roles(self):
        invalid_leader = CellGroup(
            name="Invalid Leader Cell",
            leader=self.membership_lead,
            area_leader=self.area_leader,
            meeting_day=MeetingDay.FRIDAY,
            meeting_time=time(18, 0),
            location="3 Oikos Way",
        )
        invalid_area = CellGroup(
            name="Invalid Area Cell",
            leader=self.cell_leader,
            area_leader=self.cell_leader,
            meeting_day=MeetingDay.FRIDAY,
            meeting_time=time(18, 0),
            location="4 Oikos Way",
        )

        with self.assertRaises(ValidationError) as leader_error:
            invalid_leader.full_clean()
        with self.assertRaises(ValidationError) as area_error:
            invalid_area.full_clean()

        self.assertIn("leader", leader_error.exception.message_dict)
        self.assertIn("area_leader", area_error.exception.message_dict)

    def test_required_text_and_positive_capacity_are_validated(self):
        for field, value in (("name", "   "), ("location", "   "), ("capacity", 0)):
            with self.subTest(field=field):
                values = {
                    "name": "Grace Cell",
                    "leader": self.cell_leader,
                    "area_leader": self.area_leader,
                    "meeting_day": MeetingDay.MONDAY,
                    "meeting_time": time(18, 0),
                    "location": "1 Oikos Way",
                    "capacity": 10,
                    field: value,
                }
                with self.assertRaises(ValidationError) as error:
                    create_cell_group(**values)
                self.assertIn(field, error.exception.message_dict)

    def test_database_enforces_meeting_day_and_capacity(self):
        invalid_values = (
            {"meeting_day": "funday", "capacity": 10},
            {"meeting_day": MeetingDay.MONDAY, "capacity": 0},
        )
        for index, invalid in enumerate(invalid_values):
            with self.subTest(invalid=invalid), self.assertRaises(
                IntegrityError
            ), transaction.atomic():
                CellGroup.objects.create(
                    name=f"Invalid Cell {index}",
                    leader=self.cell_leader,
                    meeting_time=time(18, 0),
                    location="1 Oikos Way",
                    **invalid,
                )

    def test_leadership_reassignment_services_replace_only_the_cell_links(self):
        group = self.create_group()

        updated = assign_cell_group_leader(
            cell_group=group,
            leader=self.other_cell_leader,
        )
        updated = assign_cell_group_area_leader(
            cell_group=updated,
            area_leader=self.other_area_leader,
        )

        self.assertEqual(updated.leader, self.other_cell_leader)
        self.assertEqual(updated.area_leader, self.other_area_leader)
        self.assertTrue(self.cell_leader.is_active)
        self.assertTrue(self.area_leader.is_active)

    def test_area_leader_can_be_assigned_to_lead_only_their_supervised_cell(self):
        group = self.create_group()

        updated = assign_cell_group_leader(
            cell_group=group,
            leader=self.area_leader,
        )

        self.assertEqual(updated.leader, self.area_leader)
        with self.assertRaises(ValidationError):
            assign_cell_group_leader(
                cell_group=group,
                leader=self.other_area_leader,
            )
        group.refresh_from_db()
        self.assertEqual(group.leader, self.area_leader)

    def test_area_leader_replacement_preserves_invariant_atomically(self):
        group = self.create_group(
            leader=self.area_leader,
            area_leader=self.area_leader,
        )

        with self.assertRaises(ValidationError):
            assign_cell_group_area_leader(
                cell_group=group,
                area_leader=self.other_area_leader,
            )

        group.refresh_from_db()
        self.assertEqual(group.leader, self.area_leader)
        self.assertEqual(group.area_leader, self.area_leader)

    def test_leadership_services_reject_inactive_users(self):
        group = self.create_group()
        self.other_cell_leader.is_active = False
        self.other_cell_leader.save(update_fields=("is_active",))
        self.other_area_leader.is_active = False
        self.other_area_leader.save(update_fields=("is_active",))

        with self.assertRaises(ValidationError) as leader_error:
            assign_cell_group_leader(
                cell_group=group,
                leader=self.other_cell_leader,
            )
        with self.assertRaises(ValidationError) as area_error:
            assign_cell_group_area_leader(
                cell_group=group,
                area_leader=self.other_area_leader,
            )

        self.assertIn("leader_id", leader_error.exception.message_dict)
        self.assertIn("area_leader_id", area_error.exception.message_dict)


class CellMemberModelAndServiceTests(CellGroupTestMixin, TestCase):
    def setUp(self):
        self.group = self.create_group()

    def test_existing_member_creation_builds_one_current_membership(self):
        member = create_existing_cell_member(
            cell_group=self.group,
            name="  Bea Member  ",
            phone="  08000000002  ",
            joined_date=date(2026, 7, 20),
        )

        self.assertEqual(member.name, "Bea Member")
        self.assertEqual(member.phone, "08000000002")
        self.assertEqual(member.source, CellMemberSource.EXISTING_MEMBER)
        self.assertIsNone(member.first_timer)
        self.assertEqual(member.status, CellMemberStatus.ACTIVE)
        self.assertEqual(member.current_cell, self.group)
        self.assertEqual(member.memberships.count(), 1)

    def test_first_timer_member_links_person_and_keeps_follow_up_stage_unchanged(self):
        first_timer = self.create_first_timer()

        member = create_first_timer_cell_member(
            cell_group=self.group,
            first_timer=first_timer,
            joined_date=date(2026, 7, 23),
        )

        self.assertEqual(member.first_timer, first_timer)
        self.assertEqual(member.source, CellMemberSource.FIRST_TIMER)
        self.assertEqual(member.name, first_timer.name)
        self.assertEqual(member.current_cell, self.group)
        first_timer.follow_up.refresh_from_db()
        self.assertEqual(first_timer.follow_up.stage, FollowUpStage.NEW)

    def test_first_timer_can_link_to_only_one_cell_member(self):
        first_timer = self.create_first_timer()
        create_first_timer_cell_member(
            cell_group=self.group,
            first_timer=first_timer,
        )

        with self.assertRaises(ValidationError):
            create_first_timer_cell_member(
                cell_group=self.group,
                first_timer=first_timer,
            )

        self.assertEqual(
            CellMember.objects.filter(first_timer=first_timer).count(),
            1,
        )

    def test_integration_eligibility_requires_an_active_current_membership(self):
        unassigned = self.create_first_timer(name="Unassigned Visitor")
        first_timer = self.create_first_timer()
        member = create_first_timer_cell_member(
            cell_group=self.group,
            first_timer=first_timer,
        )

        self.assertFalse(first_timer_has_active_cell_membership(unassigned))
        self.assertTrue(first_timer_has_active_cell_membership(first_timer))

        member.status = CellMemberStatus.INACTIVE
        member.save(update_fields=("status",))
        self.assertFalse(first_timer_has_active_cell_membership(first_timer))

        member.status = CellMemberStatus.ACTIVE
        member.save(update_fields=("status",))
        membership = member.current_membership
        membership.ended_at = timezone.now()
        membership.ended_reason = MembershipEndReason.REMOVED
        membership.save()
        self.assertFalse(first_timer_has_active_cell_membership(first_timer))

    def test_source_and_first_timer_link_must_match(self):
        first_timer = self.create_first_timer()
        missing_link = CellMember(
            name="Missing Link",
            source=CellMemberSource.FIRST_TIMER,
        )
        unexpected_link = CellMember(
            name="Unexpected Link",
            source=CellMemberSource.EXISTING_MEMBER,
            first_timer=first_timer,
        )

        with self.assertRaises(ValidationError) as missing_error:
            missing_link.full_clean()
        with self.assertRaises(ValidationError) as unexpected_error:
            unexpected_link.full_clean()

        self.assertIn("first_timer", missing_error.exception.message_dict)
        self.assertIn("first_timer", unexpected_error.exception.message_dict)

    def test_database_enforces_source_link_and_status_values(self):
        first_timer = self.create_first_timer()
        invalid_rows = (
            {
                "name": "Invalid Existing",
                "source": CellMemberSource.EXISTING_MEMBER,
                "first_timer": first_timer,
            },
            {
                "name": "Invalid Status",
                "source": CellMemberSource.EXISTING_MEMBER,
                "status": "unknown",
            },
        )
        for row in invalid_rows:
            with self.subTest(row=row), self.assertRaises(
                IntegrityError
            ), transaction.atomic():
                CellMember.objects.create(**row)

    def test_status_timestamp_changes_only_when_status_changes(self):
        member = create_existing_cell_member(
            cell_group=self.group,
            name="Bea Member",
        )
        original = member.status_updated_at
        later = original + timedelta(hours=1)

        with patch("cellgroups.models.timezone.now", return_value=later):
            member.phone = "08000000002"
            member.save(update_fields=("phone",))
            member.refresh_from_db()
            self.assertEqual(member.status_updated_at, original)

            member.status = CellMemberStatus.INACTIVE
            member.save(update_fields=("status",))
            member.refresh_from_db()
            self.assertEqual(member.status_updated_at, later)

    def test_inactive_members_remain_in_the_normal_queryset(self):
        member = create_existing_cell_member(
            cell_group=self.group,
            name="Inactive Member",
        )
        member.status = CellMemberStatus.INACTIVE
        member.save(update_fields=("status",))

        self.assertTrue(CellMember.objects.filter(pk=member.pk).exists())
        self.assertEqual(member.current_cell, self.group)

    def test_member_and_membership_creation_are_atomic(self):
        with patch(
            "cellgroups.services.CellMembership.save",
            side_effect=RuntimeError("membership unavailable"),
        ):
            with self.assertRaisesMessage(RuntimeError, "membership unavailable"):
                create_existing_cell_member(
                    cell_group=self.group,
                    name="Never Persisted",
                )

        self.assertFalse(CellMember.objects.filter(name="Never Persisted").exists())


class CellMembershipModelTests(CellGroupTestMixin, TestCase):
    def setUp(self):
        self.first_group = self.create_group(name="Grace Cell")
        self.second_group = self.create_group(
            name="Hope Cell",
            leader=self.other_cell_leader,
        )
        self.member = create_existing_cell_member(
            cell_group=self.first_group,
            name="Bea Member",
        )

    def test_database_allows_only_one_current_membership(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            CellMembership.objects.create(
                member=self.member,
                cell_group=self.second_group,
            )

        self.assertEqual(
            self.member.memberships.filter(ended_at__isnull=True).count(),
            1,
        )

    def test_closed_history_is_preserved_when_a_new_membership_starts(self):
        original = self.member.current_membership
        transfer_time = original.started_at + timedelta(days=7)
        original.ended_at = transfer_time
        original.ended_reason = MembershipEndReason.TRANSFERRED
        original.ended_by = self.area_leader
        original.full_clean()
        original.save()

        current = CellMembership.objects.create(
            member=self.member,
            cell_group=self.second_group,
            started_at=transfer_time,
        )

        self.assertEqual(self.member.memberships.count(), 2)
        self.assertEqual(self.member.current_membership, current)
        self.assertEqual(self.member.current_cell, self.second_group)
        self.assertEqual(original.cell_group, self.first_group)
        self.assertEqual(current.retention_started_at, transfer_time)

    def test_membership_end_requires_valid_time_and_reason(self):
        membership = self.member.current_membership
        membership.ended_at = membership.started_at - timedelta(seconds=1)

        with self.assertRaises(ValidationError) as time_error:
            membership.full_clean()

        membership.ended_at = membership.started_at + timedelta(days=1)
        membership.ended_reason = ""
        with self.assertRaises(ValidationError) as reason_error:
            membership.full_clean()

        self.assertIn("ended_at", time_error.exception.message_dict)
        self.assertIn("ended_reason", reason_error.exception.message_dict)

    def test_database_enforces_end_metadata_consistency(self):
        membership = self.member.current_membership

        with self.assertRaises(IntegrityError), transaction.atomic():
            CellMembership.objects.filter(pk=membership.pk).update(
                ended_reason=MembershipEndReason.TRANSFERRED
            )


class CellGroupAdminTests(TestCase):
    def test_phase_three_models_are_registered(self):
        for model in (CellGroup, CellMember, CellMembership, AssignmentEmail):
            with self.subTest(model=model.__name__):
                self.assertIn(model, admin.site._registry)
