from datetime import datetime, time, timedelta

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
    CareCheckIn,
    CellMembership,
    CellMemberStatus,
    MeetingDay,
    MemberStatusTransition,
    MembershipEndReason,
)
from cellgroups.services import (
    create_care_check_in,
    create_cell_group,
    create_existing_cell_member,
    create_first_timer_cell_member,
    soft_delete_care_check_in,
    submit_cell_attendance,
    update_care_check_in,
)
from firsttimers.services import create_first_timer
from followup.models import FollowUpStage


class CareActivityTestMixin:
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
            username = f"care-{role.replace('_', '-')}"
            cls.users[role] = create(
                username=username,
                email=f"{username}@example.org",
                password=None,
                **({} if role == UserRole.ADMIN else {"role": role}),
            )
        cls.other_cell_leader = User.objects.create_user(
            username="care-other-cell",
            email="care-other-cell@example.org",
            password=None,
            role=UserRole.CELL_LEADER,
        )
        cls.other_area_leader = User.objects.create_user(
            username="care-other-area",
            email="care-other-area@example.org",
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

    @staticmethod
    def meeting_at(cell_group, meeting_date):
        return timezone.make_aware(
            datetime.combine(meeting_date, cell_group.meeting_time),
            timezone.get_current_timezone(),
        )

    def set_membership_start(self, member, cell_group, start_date):
        started_at = self.meeting_at(cell_group, start_date)
        membership = member.current_membership
        CellMembership.objects.filter(pk=membership.pk).update(
            started_at=started_at
        )
        membership.refresh_from_db()
        return membership

    def create_member(self, cell_group, name="Ada Member", start_date=None):
        member = create_existing_cell_member(
            cell_group=cell_group,
            name=name,
            phone="08010000000",
        )
        start_date = start_date or timezone.localdate() - timedelta(days=30)
        self.set_membership_start(member, cell_group, start_date)
        return member

    def create_first_timer_member(
        self,
        cell_group,
        *,
        name="Ada Visitor",
        start_date=None,
    ):
        first_timer = create_first_timer(
            name=name,
            phone="08020000000",
            service_date=timezone.localdate() - timedelta(days=30),
        )
        member = create_first_timer_cell_member(
            cell_group=cell_group,
            first_timer=first_timer,
        )
        start_date = start_date or timezone.localdate() - timedelta(days=20)
        self.set_membership_start(member, cell_group, start_date)
        return first_timer, member

    def transfer_member(self, member, target_group, transferred_at):
        old_membership = member.current_membership
        old_membership.ended_at = transferred_at
        old_membership.ended_reason = MembershipEndReason.TRANSFERRED
        old_membership.ended_by = self.users[UserRole.COORDINATOR]
        old_membership.save(
            update_fields=("ended_at", "ended_reason", "ended_by")
        )
        return CellMembership.objects.create(
            member=member,
            cell_group=target_group,
            started_at=transferred_at,
        )


class CareCheckInModelAndServiceTests(CareActivityTestMixin, TestCase):
    def setUp(self):
        self.group = self.create_group()
        self.start_date = timezone.localdate() - timedelta(days=10)
        self.member = self.create_member(
            self.group,
            start_date=self.start_date,
        )

    def test_creation_snapshots_each_member_status_and_normalizes_notes(self):
        for status_value in CellMemberStatus.values:
            with self.subTest(status_value=status_value):
                self.member.status = status_value
                self.member.save(update_fields=("status",))
                check_in = create_care_check_in(
                    member=self.member,
                    checked_in_by=self.users[UserRole.CELL_LEADER],
                    check_in_date=timezone.localdate(),
                    notes=f"  Care notes for {status_value}.  ",
                )

                self.assertEqual(
                    check_in.member_status_at_time,
                    status_value,
                )
                self.assertEqual(
                    check_in.notes,
                    f"Care notes for {status_value}.",
                )
                self.assertEqual(
                    check_in.membership,
                    self.member.current_membership,
                )

    def test_creation_rejects_future_blank_and_pre_membership_values(self):
        invalid_values = (
            {
                "check_in_date": timezone.localdate() + timedelta(days=1),
                "notes": "Future",
            },
            {
                "check_in_date": timezone.localdate(),
                "notes": "   ",
            },
            {
                "check_in_date": self.start_date - timedelta(days=1),
                "notes": "Before membership",
            },
        )
        for values in invalid_values:
            with self.subTest(values=values), self.assertRaises(ValidationError):
                create_care_check_in(
                    member=self.member,
                    checked_in_by=self.users[UserRole.AREA_LEADER],
                    **values,
                )
        self.assertFalse(CareCheckIn.objects.exists())

    def test_edit_preserves_creator_membership_and_status_snapshot(self):
        self.member.status = CellMemberStatus.AT_RISK
        self.member.save(update_fields=("status",))
        check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.CELL_LEADER],
            check_in_date=timezone.localdate() - timedelta(days=1),
            notes="Initial notes",
        )
        original_membership = check_in.membership
        self.member.status = CellMemberStatus.CRITICAL
        self.member.save(update_fields=("status",))

        updated = update_care_check_in(
            check_in=check_in,
            check_in_date=timezone.localdate(),
            notes="  Updated care notes  ",
        )

        self.assertEqual(updated.notes, "Updated care notes")
        self.assertEqual(updated.membership, original_membership)
        self.assertEqual(
            updated.checked_in_by,
            self.users[UserRole.CELL_LEADER],
        )
        self.assertEqual(
            updated.member_status_at_time,
            CellMemberStatus.AT_RISK,
        )

    def test_edit_rejects_date_after_original_membership_ended(self):
        check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.COORDINATOR],
            check_in_date=timezone.localdate() - timedelta(days=3),
            notes="Care before transfer",
        )
        new_group = self.create_group(
            name="New Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        self.transfer_member(
            self.member,
            new_group,
            timezone.now() - timedelta(days=1),
        )

        with self.assertRaises(ValidationError) as error:
            update_care_check_in(
                check_in=check_in,
                check_in_date=timezone.localdate(),
            )

        self.assertIn("check_in_date", error.exception.message_dict)

    def test_soft_deletion_is_audited_and_idempotent(self):
        check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.COORDINATOR],
            check_in_date=timezone.localdate(),
            notes="Coordinator care",
        )
        deleted_at = timezone.now()

        deleted = soft_delete_care_check_in(
            check_in=check_in,
            deleted_by=self.users[UserRole.ADMIN],
            deleted_at=deleted_at,
        )
        deleted_again = soft_delete_care_check_in(
            check_in=deleted,
            deleted_by=self.users[UserRole.ADMIN],
        )

        self.assertEqual(deleted.deleted_at, deleted_at)
        self.assertEqual(deleted.deleted_by, self.users[UserRole.ADMIN])
        self.assertEqual(deleted_again.deleted_at, deleted_at)
        self.assertTrue(deleted.is_deleted)

    def test_model_constraints_and_admin_registration(self):
        invalid = CareCheckIn(
            membership=self.member.current_membership,
            checked_in_by=self.users[UserRole.ADMIN],
            check_in_date=timezone.localdate(),
            notes="Invalid deletion",
            member_status_at_time=CellMemberStatus.ACTIVE,
            deleted_at=timezone.now(),
        )
        with self.assertRaises(ValidationError):
            invalid.full_clean()

        with self.assertRaises(IntegrityError), transaction.atomic():
            CareCheckIn.objects.create(
                membership=self.member.current_membership,
                checked_in_by=self.users[UserRole.ADMIN],
                check_in_date=timezone.localdate(),
                notes="Invalid status",
                member_status_at_time="unknown",
            )
        self.assertIn(CareCheckIn, admin.site._registry)
        model_admin = admin.site._registry[CareCheckIn]
        self.assertFalse(model_admin.has_add_permission(request=None))
        self.assertFalse(model_admin.has_change_permission(request=None))
        self.assertFalse(model_admin.has_delete_permission(request=None))


class CareCheckInAPITests(CareActivityTestMixin, APITestCase):
    def setUp(self):
        self.group = self.create_group()
        self.member = self.create_member(self.group)
        self.list_url = reverse(
            "cellmembers:checkins",
            args=[self.member.pk],
        )

    def create_via_api(self, user=None, notes="Care notes", check_in_date=None):
        self.client.force_authenticate(
            user or self.users[UserRole.CELL_LEADER]
        )
        return self.client.post(
            self.list_url,
            {
                "check_in_date": (
                    check_in_date or timezone.localdate()
                ).isoformat(),
                "notes": notes,
            },
            format="json",
        )

    def test_scoped_roles_can_create_and_read_chronological_history(self):
        roles = (
            UserRole.ADMIN,
            UserRole.COORDINATOR,
            UserRole.AREA_LEADER,
            UserRole.CELL_LEADER,
        )
        dates = [
            timezone.localdate() - timedelta(days=index)
            for index in range(len(roles))
        ]
        for role, check_in_date in zip(roles, dates):
            with self.subTest(role=role):
                response = self.create_via_api(
                    user=self.users[role],
                    notes=f"Notes from {role}",
                    check_in_date=check_in_date,
                )
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                self.assertEqual(
                    response.data["member_status_at_time"],
                    CellMemberStatus.ACTIVE,
                )

        self.client.force_authenticate(self.users[UserRole.AREA_LEADER])
        history = self.client.get(self.list_url)
        self.assertEqual(history.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [item["check_in_date"] for item in history.data],
            sorted(check_in_date.isoformat() for check_in_date in dates),
        )

    def test_assignment_and_unrelated_roles_are_forbidden(self):
        for role in (
            UserRole.MEMBERSHIP_LEAD,
            UserRole.CALL_CENTRE_MEMBER,
        ):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                self.assertEqual(
                    self.client.get(self.list_url).status_code,
                    status.HTTP_403_FORBIDDEN,
                )
                self.assertEqual(
                    self.client.post(
                        self.list_url,
                        {"notes": "Forbidden"},
                        format="json",
                    ).status_code,
                    status.HTTP_403_FORBIDDEN,
                )

        outside_group = self.create_group(
            name="Outside Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        outside_member = self.create_member(outside_group, name="Outside Member")
        outside_url = reverse(
            "cellmembers:checkins",
            args=[outside_member.pk],
        )
        for role in (UserRole.CELL_LEADER, UserRole.AREA_LEADER):
            with self.subTest(outside_role=role):
                self.client.force_authenticate(self.users[role])
                self.assertEqual(
                    self.client.get(outside_url).status_code,
                    status.HTTP_403_FORBIDDEN,
                )

    def test_only_creator_in_current_scope_can_edit(self):
        created = self.create_via_api()
        check_in_id = created.data["id"]
        detail_url = reverse(
            "cellmembers:checkin-detail",
            args=[self.member.pk, check_in_id],
        )

        for user in (
            self.users[UserRole.AREA_LEADER],
            self.users[UserRole.COORDINATOR],
            self.users[UserRole.ADMIN],
        ):
            with self.subTest(user=user.role):
                self.client.force_authenticate(user)
                self.assertEqual(
                    self.client.patch(
                        detail_url,
                        {"notes": "Someone else's edit"},
                        format="json",
                    ).status_code,
                    status.HTTP_403_FORBIDDEN,
                )

        self.client.force_authenticate(self.users[UserRole.CELL_LEADER])
        updated = self.client.patch(
            detail_url,
            {"notes": "Creator updated this"},
            format="json",
        )
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(updated.data["notes"], "Creator updated this")
        self.assertTrue(updated.data["can_edit"])
        self.assertFalse(updated.data["can_delete"])

    def test_only_admin_can_soft_delete_and_deleted_entries_are_hidden(self):
        created = self.create_via_api(user=self.users[UserRole.COORDINATOR])
        detail_url = reverse(
            "cellmembers:checkin-detail",
            args=[self.member.pk, created.data["id"]],
        )
        self.client.force_authenticate(self.users[UserRole.COORDINATOR])
        self.assertEqual(
            self.client.delete(detail_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(self.users[UserRole.ADMIN])
        deleted = self.client.delete(detail_url)
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        check_in = CareCheckIn.objects.get(pk=created.data["id"])
        self.assertIsNotNone(check_in.deleted_at)
        self.assertEqual(check_in.deleted_by, self.users[UserRole.ADMIN])
        self.assertEqual(self.client.get(self.list_url).data, [])
        self.assertEqual(
            self.client.patch(
                detail_url,
                {"notes": "Cannot edit deleted"},
                format="json",
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_transfer_hands_history_to_new_leaders_and_revokes_creator_editing(self):
        old_check_in = self.create_via_api().data
        old_detail_url = reverse(
            "cellmembers:checkin-detail",
            args=[self.member.pk, old_check_in["id"]],
        )
        new_group = self.create_group(
            name="New Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        self.transfer_member(
            self.member,
            new_group,
            timezone.now(),
        )

        self.client.force_authenticate(self.users[UserRole.CELL_LEADER])
        self.assertEqual(
            self.client.get(self.list_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                old_detail_url,
                {"notes": "Old creator edit"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(self.other_cell_leader)
        history = self.client.get(self.list_url)
        self.assertEqual(history.status_code, status.HTTP_200_OK)
        self.assertEqual(history.data[0]["notes"], "Care notes")
        self.assertEqual(
            self.client.patch(
                old_detail_url,
                {"notes": "New leader edit"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        new_check_in = self.client.post(
            self.list_url,
            {"notes": "New leader care"},
            format="json",
        )
        self.assertEqual(new_check_in.status_code, status.HTTP_201_CREATED)

    def test_global_creator_cannot_move_old_checkin_past_membership_end(self):
        created = self.create_via_api(
            user=self.users[UserRole.COORDINATOR],
            check_in_date=timezone.localdate() - timedelta(days=3),
        )
        detail_url = reverse(
            "cellmembers:checkin-detail",
            args=[self.member.pk, created.data["id"]],
        )
        new_group = self.create_group(
            name="New Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        self.transfer_member(
            self.member,
            new_group,
            timezone.now() - timedelta(days=1),
        )
        self.client.force_authenticate(self.users[UserRole.COORDINATOR])

        response = self.client.patch(
            detail_url,
            {"check_in_date": timezone.localdate().isoformat()},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("check_in_date", response.data)

    def test_validation_rejects_future_empty_and_undeclared_updates(self):
        future = self.create_via_api(
            check_in_date=timezone.localdate() + timedelta(days=1)
        )
        blank = self.create_via_api(notes="   ")
        unknown = self.client.post(
            self.list_url,
            {"notes": "Valid", "member_status_at_time": "active"},
            format="json",
        )
        self.assertEqual(future.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(blank.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(unknown.status_code, status.HTTP_400_BAD_REQUEST)

        valid = self.create_via_api()
        detail_url = reverse(
            "cellmembers:checkin-detail",
            args=[self.member.pk, valid.data["id"]],
        )
        self.assertEqual(
            self.client.patch(detail_url, {}, format="json").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.patch(
                detail_url,
                {"member_status_at_time": "critical"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )


class FirstTimerCellActivityAPITests(CareActivityTestMixin, APITestCase):
    def setUp(self):
        self.group = self.create_group()
        self.start_date = timezone.localdate() - timedelta(days=12)
        self.first_timer, self.member = self.create_first_timer_member(
            self.group,
            start_date=self.start_date,
        )
        self.url = reverse(
            "firsttimers:cell-activity",
            args=[self.first_timer.reference],
        )

    def submit(self, offset, present=False):
        return submit_cell_attendance(
            cell_group=self.group,
            meeting_date=self.start_date + timedelta(days=offset),
            present_member_ids=[self.member.pk] if present else [],
            submitted_by=self.users[UserRole.CELL_LEADER],
        )

    def test_full_scope_roles_receive_complete_person_history(self):
        self.submit(1)
        early_check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.CELL_LEADER],
            check_in_date=self.start_date + timedelta(days=1),
            notes="Early care",
        )
        self.submit(2)
        self.submit(3)
        self.submit(4)
        self.submit(5)
        self.submit(6)
        late_check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.AREA_LEADER],
            check_in_date=self.start_date + timedelta(days=6),
            notes="Late care",
        )

        for role in (
            UserRole.ADMIN,
            UserRole.COORDINATOR,
            UserRole.AREA_LEADER,
            UserRole.CELL_LEADER,
        ):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.get(self.url)
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertFalse(
                    response.data["limited_to_first_four_meetings"]
                )
                self.assertEqual(len(response.data["attendance"]), 6)
                self.assertEqual(
                    {item["id"] for item in response.data["check_ins"]},
                    {early_check_in.pk, late_check_in.pk},
                )
                self.assertEqual(
                    response.data["current_status"],
                    CellMemberStatus.CRITICAL,
                )

    def test_membership_lead_is_capped_at_four_meetings_and_historical_status(self):
        self.submit(1)
        self.submit(2)
        early_check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.CELL_LEADER],
            check_in_date=self.start_date + timedelta(days=2),
            notes="Visible care",
        )
        self.submit(3)
        self.submit(4)
        self.submit(5)
        self.submit(6)
        hidden_check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.AREA_LEADER],
            check_in_date=self.start_date + timedelta(days=6),
            notes="Hidden care",
        )
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["limited_to_first_four_meetings"])
        self.assertTrue(response.data["window_closed"])
        self.assertEqual(len(response.data["attendance"]), 4)
        self.assertEqual(
            [item["id"] for item in response.data["check_ins"]],
            [early_check_in.pk],
        )
        self.assertNotIn(
            hidden_check_in.pk,
            [item["id"] for item in response.data["check_ins"]],
        )
        self.assertEqual(
            response.data["current_status"],
            CellMemberStatus.AT_RISK,
        )
        self.assertEqual(
            [item["new_status"] for item in response.data["status_transitions"]],
            [CellMemberStatus.AT_RISK],
        )

    def test_membership_lead_sees_open_window_until_fourth_meeting(self):
        self.submit(1, present=True)
        self.submit(2)
        self.submit(3)
        check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.AREA_LEADER],
            check_in_date=self.start_date + timedelta(days=3),
            notes="Current visible care",
        )
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["window_closed"])
        self.assertEqual(len(response.data["attendance"]), 3)
        self.assertEqual(response.data["check_ins"][0]["id"], check_in.pk)

    def test_membership_lead_does_not_see_checkins_created_or_edited_after_cutoff(self):
        self.submit(1)
        early_check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.CELL_LEADER],
            check_in_date=self.start_date + timedelta(days=1),
            notes="Originally visible care",
        )
        self.submit(2)
        self.submit(3)
        self.submit(4)
        update_care_check_in(
            check_in=early_check_in,
            notes="Edited after handoff",
        )
        late_backdated = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.AREA_LEADER],
            check_in_date=self.start_date + timedelta(days=2),
            notes="Backdated after handoff",
        )
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["check_ins"], [])
        self.assertNotContains(response, "Edited after handoff")
        self.assertNotContains(response, "Backdated after handoff")
        self.assertNotIn(
            late_backdated.pk,
            [item["id"] for item in response.data["check_ins"]],
        )

    def test_transfer_grants_new_leaders_complete_old_and_new_activity(self):
        self.submit(1, present=True)
        old_check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.CELL_LEADER],
            check_in_date=self.start_date + timedelta(days=1),
            notes="Old cell care",
        )
        new_group = self.create_group(
            name="New Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        transfer_at = self.meeting_at(
            self.group,
            self.start_date + timedelta(days=2),
        ) - timedelta(hours=1)
        self.transfer_member(self.member, new_group, transfer_at)
        submit_cell_attendance(
            cell_group=new_group,
            meeting_date=self.start_date + timedelta(days=2),
            present_member_ids=[self.member.pk],
            submitted_by=self.other_cell_leader,
        )
        new_check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.other_cell_leader,
            check_in_date=self.start_date + timedelta(days=2),
            notes="New cell care",
        )

        self.client.force_authenticate(self.users[UserRole.CELL_LEADER])
        self.assertEqual(
            self.client.get(self.url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.force_authenticate(self.other_cell_leader)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["attendance"]), 2)
        self.assertEqual(
            {item["id"] for item in response.data["check_ins"]},
            {old_check_in.pk, new_check_in.pk},
        )
        self.assertEqual(
            {
                item["cell_group"]["id"]
                for item in response.data["attendance"]
            },
            {self.group.pk, new_group.pk},
        )

    def test_membership_lead_window_restarts_from_current_assignment(self):
        self.submit(1, present=True)
        new_group = self.create_group(
            name="New Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        transfer_at = self.meeting_at(
            self.group,
            self.start_date + timedelta(days=2),
        ) - timedelta(hours=1)
        self.transfer_member(self.member, new_group, transfer_at)
        for offset in (2, 3):
            submit_cell_attendance(
                cell_group=new_group,
                meeting_date=self.start_date + timedelta(days=offset),
                present_member_ids=[self.member.pk],
                submitted_by=self.other_cell_leader,
            )
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["attendance"]), 2)
        self.assertEqual(
            {
                item["cell_group"]["id"]
                for item in response.data["attendance"]
            },
            {new_group.pk},
        )
        self.assertFalse(response.data["window_closed"])

    def test_call_centre_unrelated_and_previous_leaders_are_denied(self):
        outside_group = self.create_group(
            name="Outside Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        self.create_member(outside_group, name="Unrelated Member")
        for user in (
            self.users[UserRole.CALL_CENTRE_MEMBER],
            self.other_cell_leader,
            self.other_area_leader,
        ):
            with self.subTest(user=user.username):
                self.client.force_authenticate(user)
                self.assertEqual(
                    self.client.get(self.url).status_code,
                    status.HTTP_403_FORBIDDEN,
                )

    def test_integrated_first_timer_remains_available_to_allowed_roles(self):
        self.first_timer.follow_up.stage = FollowUpStage.INTEGRATED
        self.first_timer.follow_up.save(
            update_fields=("stage", "stage_changed_at", "updated_at")
        )
        for role in (
            UserRole.MEMBERSHIP_LEAD,
            UserRole.CELL_LEADER,
            UserRole.AREA_LEADER,
        ):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                self.assertEqual(
                    self.client.get(self.url).status_code,
                    status.HTTP_200_OK,
                )

    def test_activity_never_exposes_another_member_or_deleted_check_in(self):
        other_member = self.create_member(self.group, name="Private Other Member")
        deleted = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.ADMIN],
            check_in_date=timezone.localdate(),
            notes="Deleted private care",
        )
        soft_delete_care_check_in(
            check_in=deleted,
            deleted_by=self.users[UserRole.ADMIN],
        )
        create_care_check_in(
            member=other_member,
            checked_in_by=self.users[UserRole.ADMIN],
            check_in_date=timezone.localdate(),
            notes="Other member care",
        )
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["member"]["id"], self.member.pk)
        self.assertNotContains(response, "Private Other Member")
        self.assertNotContains(response, "Deleted private care")


class CellMemberActivityAPITests(CareActivityTestMixin, APITestCase):
    def setUp(self):
        self.group = self.create_group()
        self.start_date = timezone.localdate() - timedelta(days=8)
        self.member = self.create_member(
            self.group,
            start_date=self.start_date,
        )
        self.url = reverse("cellmembers:activity", args=[self.member.pk])

    def test_current_leaders_receive_combined_transfer_aware_history(self):
        submit_cell_attendance(
            cell_group=self.group,
            meeting_date=self.start_date + timedelta(days=1),
            present_member_ids=[self.member.pk],
            submitted_by=self.users[UserRole.CELL_LEADER],
        )
        old_check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.CELL_LEADER],
            check_in_date=self.start_date + timedelta(days=1),
            notes="Old cell care",
        )
        new_group = self.create_group(
            name="New Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        transferred_at = self.meeting_at(
            self.group,
            self.start_date + timedelta(days=2),
        ) - timedelta(hours=1)
        self.transfer_member(self.member, new_group, transferred_at)
        submit_cell_attendance(
            cell_group=new_group,
            meeting_date=self.start_date + timedelta(days=2),
            present_member_ids=[],
            submitted_by=self.other_cell_leader,
        )
        new_check_in = create_care_check_in(
            member=self.member,
            checked_in_by=self.other_cell_leader,
            check_in_date=self.start_date + timedelta(days=2),
            notes="New cell care",
        )

        self.client.force_authenticate(self.other_cell_leader)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["member"]["id"], self.member.pk)
        self.assertEqual(
            response.data["current_membership"]["cell_group"]["id"],
            new_group.pk,
        )
        self.assertEqual(len(response.data["attendance"]), 2)
        self.assertEqual(
            {item["id"] for item in response.data["check_ins"]},
            {old_check_in.pk, new_check_in.pk},
        )
        self.assertEqual(
            {
                item["cell_group"]["id"]
                for item in response.data["attendance"]
            },
            {self.group.pk, new_group.pk},
        )

        self.client.force_authenticate(self.users[UserRole.CELL_LEADER])
        self.assertEqual(
            self.client.get(self.url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_global_ministry_roles_can_access_but_pipeline_roles_cannot(self):
        for role in (UserRole.ADMIN, UserRole.COORDINATOR):
            with self.subTest(allowed_role=role):
                self.client.force_authenticate(self.users[role])
                self.assertEqual(
                    self.client.get(self.url).status_code,
                    status.HTTP_200_OK,
                )

        for role in (UserRole.MEMBERSHIP_LEAD, UserRole.CALL_CENTRE_MEMBER):
            with self.subTest(forbidden_role=role):
                self.client.force_authenticate(self.users[role])
                self.assertEqual(
                    self.client.get(self.url).status_code,
                    status.HTTP_403_FORBIDDEN,
                )

    def test_deleted_checkins_are_not_returned(self):
        deleted = create_care_check_in(
            member=self.member,
            checked_in_by=self.users[UserRole.ADMIN],
            check_in_date=timezone.localdate(),
            notes="Deleted care",
        )
        soft_delete_care_check_in(
            check_in=deleted,
            deleted_by=self.users[UserRole.ADMIN],
        )
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["check_ins"], [])
