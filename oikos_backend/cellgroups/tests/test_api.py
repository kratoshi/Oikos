from datetime import date, time
from smtplib import SMTPException
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.roles import UserRole
from cellgroups.models import (
    AssignmentEmail,
    AssignmentEmailStatus,
    CellMembership,
    CellMemberStatus,
    MeetingDay,
)
from cellgroups.services import (
    assign_first_timer_to_cell,
    create_cell_group,
    create_existing_cell_member,
    send_assignment_email,
)
from firsttimers.services import create_first_timer
from followup.models import FollowUpStage


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    DEFAULT_FROM_EMAIL="Oikos <care@example.org>",
)
class CellGroupAPIBase(APITestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.users = {}
        for role in UserRole.values:
            username = f"cell-api-{role.replace('_', '-')}"
            create = (
                User.objects.create_superuser
                if role == UserRole.ADMIN
                else User.objects.create_user
            )
            cls.users[role] = create(
                username=username,
                email=f"{username}@example.org",
                password=None,
                **({} if role == UserRole.ADMIN else {"role": role}),
            )
        cls.other_area = User.objects.create_user(
            username="cell-api-other-area",
            email="cell-api-other-area@example.org",
            password=None,
            role=UserRole.AREA_LEADER,
        )
        cls.other_cell = User.objects.create_user(
            username="cell-api-other-cell",
            email="cell-api-other-cell@example.org",
            password=None,
            role=UserRole.CELL_LEADER,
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
    def create_first_timer(index=1, **overrides):
        values = {
            "name": f"Visitor {index}",
            "phone": f"08000000{index:03d}",
            "service_date": date(2026, 7, 19),
        }
        values.update(overrides)
        return create_first_timer(**values)

    def assign(self, first_timer, group, user=None, execute_emails=False):
        user = user or self.users[UserRole.MEMBERSHIP_LEAD]
        context = self.captureOnCommitCallbacks(execute=execute_emails)
        with context:
            return assign_first_timer_to_cell(
                first_timer=first_timer,
                cell_group=group,
                assigned_by=user,
            )


class CellGroupDirectoryAndRosterAPITests(CellGroupAPIBase):
    def test_directory_is_scoped_and_assignment_roles_receive_basic_data(self):
        first = self.create_group(name="Grace Cell")
        second = self.create_group(
            name="Hope Cell",
            leader=self.other_cell,
            area_leader=self.other_area,
        )
        create_existing_cell_member(cell_group=first, name="Existing Member")
        url = reverse("cellgroups:list-create")

        expected_ids = {
            UserRole.ADMIN: {first.pk, second.pk},
            UserRole.COORDINATOR: {first.pk, second.pk},
            UserRole.AREA_LEADER: {first.pk},
            UserRole.CELL_LEADER: {first.pk},
            UserRole.MEMBERSHIP_LEAD: {first.pk, second.pk},
            UserRole.CALL_CENTRE_MEMBER: {first.pk, second.pk},
        }
        for role, ids in expected_ids.items():
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.get(url)
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual({item["id"] for item in response.data}, ids)
                if role in {
                    UserRole.MEMBERSHIP_LEAD,
                    UserRole.CALL_CENTRE_MEMBER,
                }:
                    self.assertNotIn("current_member_count", response.data[0])
                else:
                    matching = next(
                        item for item in response.data if item["id"] == first.pk
                    )
                    self.assertEqual(matching["current_member_count"], 1)

    def test_anonymous_user_cannot_open_directory(self):
        response = self.client.get(reverse("cellgroups:list-create"))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_admin_coordinator_and_area_leader_can_create_valid_cells(self):
        url = reverse("cellgroups:list-create")
        payload = {
            "name": "New Cell",
            "leader_id": self.users[UserRole.CELL_LEADER].pk,
            "area_leader_id": self.users[UserRole.AREA_LEADER].pk,
            "meeting_day": MeetingDay.FRIDAY,
            "meeting_time": "18:30",
            "location": "New Location",
            "capacity": 12,
        }
        for index, role in enumerate(
            (UserRole.ADMIN, UserRole.COORDINATOR, UserRole.AREA_LEADER)
        ):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.post(
                    url,
                    {**payload, "name": f"New Cell {index}"},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                if role == UserRole.AREA_LEADER:
                    self.assertEqual(
                        response.data["area_leader"]["id"],
                        self.users[UserRole.AREA_LEADER].pk,
                    )

    def test_area_leader_creation_is_limited_to_self_supervision(self):
        self.client.force_authenticate(self.users[UserRole.AREA_LEADER])
        response = self.client.post(
            reverse("cellgroups:list-create"),
            {
                "name": "Wrong Area Cell",
                "leader_id": self.other_cell.pk,
                "area_leader_id": self.other_area.pk,
                "meeting_day": MeetingDay.SUNDAY,
                "meeting_time": "17:00",
                "location": "Wrong Area",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("area_leader_id", response.data)

    def test_non_creation_roles_cannot_create_cells(self):
        for role in (
            UserRole.MEMBERSHIP_LEAD,
            UserRole.CALL_CENTRE_MEMBER,
            UserRole.CELL_LEADER,
        ):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.post(
                    reverse("cellgroups:list-create"),
                    {},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_leadership_options_are_scoped_without_general_user_exposure(self):
        url = reverse("cellgroups:leadership-options")
        self.client.force_authenticate(self.users[UserRole.AREA_LEADER])
        area_response = self.client.get(url)

        self.assertEqual(area_response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {item["id"] for item in area_response.data},
            {
                self.users[UserRole.AREA_LEADER].pk,
                self.users[UserRole.CELL_LEADER].pk,
                self.other_cell.pk,
            },
        )
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])
        self.assertEqual(
            self.client.get(url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_roster_read_and_write_scopes_are_distinct(self):
        group = self.create_group()
        create_existing_cell_member(cell_group=group, name="Existing Member")
        url = reverse("cellgroups:members", args=[group.pk])

        for role in (
            UserRole.ADMIN,
            UserRole.COORDINATOR,
            UserRole.AREA_LEADER,
            UserRole.CELL_LEADER,
        ):
            with self.subTest(read_role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.get(url)
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(len(response.data), 1)

        for role in (
            UserRole.MEMBERSHIP_LEAD,
            UserRole.CALL_CENTRE_MEMBER,
        ):
            with self.subTest(forbidden_role=role):
                self.client.force_authenticate(self.users[role])
                self.assertEqual(
                    self.client.get(url).status_code,
                    status.HTTP_403_FORBIDDEN,
                )

        self.client.force_authenticate(self.users[UserRole.AREA_LEADER])
        area_response = self.client.post(
            url,
            {"name": "Member from supervising Area Leader"},
            format="json",
        )
        self.assertEqual(area_response.status_code, status.HTTP_201_CREATED)

        for role in (
            UserRole.ADMIN,
            UserRole.COORDINATOR,
            UserRole.CELL_LEADER,
        ):
            with self.subTest(write_role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.post(
                    url,
                    {"name": f"Member from {role}"},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_multi_cell_and_supervising_area_leadership_roster_boundaries(self):
        first = self.create_group(name="First Led Cell")
        second = self.create_group(name="Second Led Cell")
        dual = self.create_group(
            name="Area-Led Cell",
            leader=self.users[UserRole.AREA_LEADER],
            area_leader=self.users[UserRole.AREA_LEADER],
        )
        outside = self.create_group(
            name="Outside Area Cell",
            leader=self.other_cell,
            area_leader=self.other_area,
        )
        self.client.force_authenticate(self.users[UserRole.CELL_LEADER])

        for group in (first, second):
            with self.subTest(group=group.name):
                response = self.client.post(
                    reverse("cellgroups:members", args=[group.pk]),
                    {"name": f"{group.name} Member"},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        self.assertEqual(
            self.client.post(
                reverse("cellgroups:members", args=[dual.pk]),
                {"name": "Out of Scope"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(self.users[UserRole.AREA_LEADER])
        for group in (first, second, dual):
            with self.subTest(area_group=group.name):
                self.assertEqual(
                    self.client.post(
                        reverse("cellgroups:members", args=[group.pk]),
                        {"name": f"Area-managed {group.name} Member"},
                        format="json",
                    ).status_code,
                    status.HTTP_201_CREATED,
                )
        self.assertEqual(
            self.client.post(
                reverse("cellgroups:members", args=[outside.pk]),
                {"name": "Outside Area Member"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_member_can_be_inactivated_and_reactivated_without_removal(self):
        group = self.create_group()
        member = create_existing_cell_member(cell_group=group, name="Member")
        url = reverse("cellmembers:status", args=[member.pk])
        self.client.force_authenticate(self.users[UserRole.CELL_LEADER])

        inactive = self.client.patch(
            url,
            {"status": CellMemberStatus.INACTIVE},
            format="json",
        )
        active = self.client.patch(
            url,
            {"status": CellMemberStatus.ACTIVE},
            format="json",
        )
        invalid = self.client.patch(
            url,
            {"status": CellMemberStatus.AT_RISK},
            format="json",
        )

        self.assertEqual(inactive.status_code, status.HTTP_200_OK)
        self.assertEqual(active.status_code, status.HTTP_200_OK)
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(
            CellMembership.objects.filter(
                member=member,
                ended_at__isnull=True,
            ).exists()
        )

        self.client.force_authenticate(self.users[UserRole.AREA_LEADER])
        area_inactive = self.client.patch(
            url,
            {"status": CellMemberStatus.INACTIVE},
            format="json",
        )
        self.assertEqual(area_inactive.status_code, status.HTTP_200_OK)


class LeadershipAssignmentAPITests(CellGroupAPIBase):
    def test_cell_group_detail_is_role_scoped_and_assignment_safe(self):
        group = self.create_group()
        outside = self.create_group(
            name="Outside Cell",
            leader=self.other_cell,
            area_leader=self.other_area,
        )

        for role in (UserRole.ADMIN, UserRole.COORDINATOR):
            with self.subTest(global_role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.get(
                    reverse("cellgroups:detail", args=[outside.pk])
                )
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertIn("current_member_count", response.data)

        for role in (UserRole.MEMBERSHIP_LEAD, UserRole.CALL_CENTRE_MEMBER):
            with self.subTest(assignment_role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.get(
                    reverse("cellgroups:detail", args=[outside.pk])
                )
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertNotIn("current_member_count", response.data)

        for user, visible, hidden in (
            (self.users[UserRole.CELL_LEADER], group, outside),
            (self.users[UserRole.AREA_LEADER], group, outside),
        ):
            with self.subTest(scoped_user=user.role):
                self.client.force_authenticate(user)
                self.assertEqual(
                    self.client.get(
                        reverse("cellgroups:detail", args=[visible.pk])
                    ).status_code,
                    status.HTTP_200_OK,
                )
                self.assertEqual(
                    self.client.get(
                        reverse("cellgroups:detail", args=[hidden.pk])
                    ).status_code,
                    status.HTTP_403_FORBIDDEN,
                )

        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.get(
                reverse("cellgroups:detail", args=[group.pk])
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_admin_and_coordinator_can_replace_any_cell_leader(self):
        for index, role in enumerate((UserRole.ADMIN, UserRole.COORDINATOR)):
            group = self.create_group(name=f"Managed Cell {index}")
            self.client.force_authenticate(self.users[role])

            response = self.client.post(
                reverse("cellgroups:assign-leader", args=[group.pk]),
                {"leader_id": self.other_cell.pk},
                format="json",
            )

            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.assertEqual(response.data["leader"]["id"], self.other_cell.pk)
            group.refresh_from_db()
            self.assertEqual(group.leader, self.other_cell)
            self.assertTrue(self.users[UserRole.CELL_LEADER].is_active)

    def test_supervising_area_leader_can_replace_cell_leaders_in_their_cells(self):
        first = self.create_group(name="First Cell")
        second = self.create_group(name="Second Cell")
        self.client.force_authenticate(self.users[UserRole.AREA_LEADER])

        for group in (first, second):
            with self.subTest(group=group.name):
                response = self.client.post(
                    reverse("cellgroups:assign-leader", args=[group.pk]),
                    {"leader_id": self.other_cell.pk},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(
                    response.data["leader"]["id"],
                    self.other_cell.pk,
                )

    def test_area_leader_cannot_replace_leader_outside_their_supervision(self):
        outside = self.create_group(
            leader=self.other_cell,
            area_leader=self.other_area,
        )
        self.client.force_authenticate(self.users[UserRole.AREA_LEADER])

        response = self.client.post(
            reverse("cellgroups:assign-leader", args=[outside.pk]),
            {"leader_id": self.users[UserRole.CELL_LEADER].pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        outside.refresh_from_db()
        self.assertEqual(outside.leader, self.other_cell)

    def test_only_cell_ministry_managers_can_use_leadership_endpoints(self):
        group = self.create_group()
        forbidden_roles = (
            UserRole.MEMBERSHIP_LEAD,
            UserRole.CALL_CENTRE_MEMBER,
            UserRole.CELL_LEADER,
        )
        for role in forbidden_roles:
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                self.assertEqual(
                    self.client.post(
                        reverse("cellgroups:assign-leader", args=[group.pk]),
                        {"leader_id": self.other_cell.pk},
                        format="json",
                    ).status_code,
                    status.HTTP_403_FORBIDDEN,
                )
                self.assertEqual(
                    self.client.post(
                        reverse(
                            "cellgroups:assign-area-leader",
                            args=[group.pk],
                        ),
                        {"area_leader_id": self.other_area.pk},
                        format="json",
                    ).status_code,
                    status.HTTP_403_FORBIDDEN,
                )

        self.client.force_authenticate(self.users[UserRole.AREA_LEADER])
        self.assertEqual(
            self.client.post(
                reverse("cellgroups:assign-area-leader", args=[group.pk]),
                {"area_leader_id": self.other_area.pk},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_admin_and_coordinator_can_replace_an_area_leader(self):
        for index, role in enumerate((UserRole.ADMIN, UserRole.COORDINATOR)):
            group = self.create_group(name=f"Area Managed Cell {index}")
            self.client.force_authenticate(self.users[role])

            response = self.client.post(
                reverse("cellgroups:assign-area-leader", args=[group.pk]),
                {"area_leader_id": self.other_area.pk},
                format="json",
            )

            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.assertEqual(
                response.data["area_leader"]["id"],
                self.other_area.pk,
            )
            group.refresh_from_db()
            self.assertEqual(group.area_leader, self.other_area)
            self.assertTrue(self.users[UserRole.AREA_LEADER].is_active)

    def test_area_leader_may_lead_only_their_currently_supervised_cell(self):
        group = self.create_group()
        self.client.force_authenticate(self.users[UserRole.COORDINATOR])

        valid = self.client.post(
            reverse("cellgroups:assign-leader", args=[group.pk]),
            {"leader_id": self.users[UserRole.AREA_LEADER].pk},
            format="json",
        )
        invalid = self.client.post(
            reverse("cellgroups:assign-leader", args=[group.pk]),
            {"leader_id": self.other_area.pk},
            format="json",
        )

        self.assertEqual(valid.status_code, status.HTTP_200_OK)
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("leader_id", invalid.data)
        group.refresh_from_db()
        self.assertEqual(group.leader, self.users[UserRole.AREA_LEADER])

    def test_area_leader_replacement_rejects_an_incompatible_current_leader(self):
        area = self.users[UserRole.AREA_LEADER]
        group = self.create_group(leader=area, area_leader=area)
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        response = self.client.post(
            reverse("cellgroups:assign-area-leader", args=[group.pk]),
            {"area_leader_id": self.other_area.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("leader", response.data)
        group.refresh_from_db()
        self.assertEqual(group.leader, area)
        self.assertEqual(group.area_leader, area)

    def test_inactive_candidates_and_unknown_fields_are_rejected(self):
        group = self.create_group()
        self.other_cell.is_active = False
        self.other_cell.save(update_fields=("is_active",))
        self.other_area.is_active = False
        self.other_area.save(update_fields=("is_active",))
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        leader_response = self.client.post(
            reverse("cellgroups:assign-leader", args=[group.pk]),
            {"leader_id": self.other_cell.pk},
            format="json",
        )
        area_response = self.client.post(
            reverse("cellgroups:assign-area-leader", args=[group.pk]),
            {"area_leader_id": self.other_area.pk},
            format="json",
        )
        unknown_response = self.client.post(
            reverse("cellgroups:assign-leader", args=[group.pk]),
            {
                "leader_id": self.users[UserRole.CELL_LEADER].pk,
                "role": UserRole.ADMIN,
            },
            format="json",
        )

        self.assertEqual(leader_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(area_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(unknown_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("role", unknown_response.data)

    def test_incompatible_role_candidates_are_rejected(self):
        group = self.create_group()
        membership_lead = self.users[UserRole.MEMBERSHIP_LEAD]
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        leader_response = self.client.post(
            reverse("cellgroups:assign-leader", args=[group.pk]),
            {"leader_id": membership_lead.pk},
            format="json",
        )
        area_response = self.client.post(
            reverse("cellgroups:assign-area-leader", args=[group.pk]),
            {"area_leader_id": membership_lead.pk},
            format="json",
        )

        self.assertEqual(leader_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(area_response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_previous_leader_loses_only_the_reassigned_cell(self):
        first = self.create_group(name="First Led Cell")
        second = self.create_group(name="Second Led Cell")
        previous = self.users[UserRole.CELL_LEADER]
        self.client.force_authenticate(self.users[UserRole.COORDINATOR])
        response = self.client.post(
            reverse("cellgroups:assign-leader", args=[first.pk]),
            {"leader_id": self.other_cell.pk},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(previous)
        self.assertEqual(
            self.client.get(
                reverse("cellgroups:members", args=[first.pk])
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(
                reverse("cellgroups:members", args=[second.pk])
            ).status_code,
            status.HTTP_200_OK,
        )

        self.client.force_authenticate(self.other_cell)
        detail = self.client.get(reverse("cellgroups:detail", args=[first.pk]))
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["leader"]["id"], self.other_cell.pk)

    def test_previous_area_leader_loses_supervising_access_after_reassignment(self):
        group = self.create_group()
        self.client.force_authenticate(self.users[UserRole.ADMIN])
        response = self.client.post(
            reverse("cellgroups:assign-area-leader", args=[group.pk]),
            {"area_leader_id": self.other_area.pk},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        members_url = reverse("cellgroups:members", args=[group.pk])
        self.client.force_authenticate(self.users[UserRole.AREA_LEADER])
        self.assertEqual(
            self.client.get(members_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.force_authenticate(self.other_area)
        self.assertEqual(
            self.client.get(members_url).status_code,
            status.HTTP_200_OK,
        )


class FirstTimerAssignmentAndIntegrationAPITests(CellGroupAPIBase):
    def test_pipeline_can_be_filtered_by_current_cell_group(self):
        first_group = self.create_group(name="Grace Cell")
        second_group = self.create_group(
            name="Hope Cell",
            leader=self.other_cell,
            area_leader=self.other_area,
        )
        first = self.create_first_timer(index=1)
        second = self.create_first_timer(index=2)
        unassigned = self.create_first_timer(index=3)
        self.assign(first, first_group)
        self.assign(second, second_group)
        self.client.force_authenticate(self.users[UserRole.CALL_CENTRE_MEMBER])

        response = self.client.get(
            reverse("firsttimers:list-create"),
            {"cell_group_id": first_group.pk},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["results"][0]["reference"],
            str(first.reference),
        )
        self.assertNotEqual(
            response.data["results"][0]["reference"],
            str(unassigned.reference),
        )

    def test_cell_group_filter_uses_only_the_current_membership(self):
        first_group = self.create_group(name="Grace Cell")
        second_group = self.create_group(
            name="Hope Cell",
            leader=self.other_cell,
            area_leader=self.other_area,
        )
        first_timer = self.create_first_timer()
        self.assign(first_timer, first_group)
        self.assign(
            first_timer,
            second_group,
            user=self.users[UserRole.CALL_CENTRE_MEMBER],
        )
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])
        url = reverse("firsttimers:list-create")

        previous = self.client.get(
            url,
            {"cell_group_id": first_group.pk},
        )
        current = self.client.get(
            url,
            {"cell_group_id": second_group.pk},
        )

        self.assertEqual(previous.status_code, status.HTTP_200_OK)
        self.assertEqual(previous.data["count"], 0)
        self.assertEqual(current.data["count"], 1)
        self.assertEqual(
            current.data["results"][0]["reference"],
            str(first_timer.reference),
        )

    def test_cell_and_area_leader_filters_cannot_expose_other_cells(self):
        visible_group = self.create_group(name="Visible Cell")
        outside_group = self.create_group(
            name="Outside Cell",
            leader=self.other_cell,
            area_leader=self.other_area,
        )
        visible = self.create_first_timer(index=1)
        outside = self.create_first_timer(index=2)
        self.assign(visible, visible_group)
        self.assign(outside, outside_group)
        url = reverse("firsttimers:list-create")

        for role in (UserRole.CELL_LEADER, UserRole.AREA_LEADER):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                visible_response = self.client.get(
                    url,
                    {"cell_group_id": visible_group.pk},
                )
                outside_response = self.client.get(
                    url,
                    {"cell_group_id": outside_group.pk},
                )
                self.assertEqual(visible_response.data["count"], 1)
                self.assertEqual(outside_response.data["count"], 0)

    def test_cell_group_filter_combines_with_existing_filters(self):
        group = self.create_group()
        matching = self.create_first_timer(
            index=1,
            service_date=date(2026, 7, 19),
        )
        wrong_stage = self.create_first_timer(
            index=2,
            service_date=date(2026, 7, 19),
        )
        wrong_date = self.create_first_timer(
            index=3,
            service_date=date(2026, 7, 1),
        )
        for first_timer in (matching, wrong_stage, wrong_date):
            self.assign(first_timer, group)
        wrong_stage.follow_up.stage = FollowUpStage.CONTACTED
        wrong_stage.follow_up.save(update_fields=("stage",))
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        response = self.client.get(
            reverse("firsttimers:list-create"),
            {
                "cell_group_id": group.pk,
                "stage": FollowUpStage.ASSIGNED,
                "service_date_from": "2026-07-10",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["results"][0]["reference"],
            str(matching.reference),
        )

    def test_invalid_cell_group_filters_return_validation_errors(self):
        self.client.force_authenticate(self.users[UserRole.ADMIN])
        url = reverse("firsttimers:list-create")

        for value in ("not-an-id", "0", "-1"):
            with self.subTest(value=value):
                response = self.client.get(url, {"cell_group_id": value})
                self.assertEqual(
                    response.status_code,
                    status.HTTP_400_BAD_REQUEST,
                )
                self.assertIn("cell_group_id", response.data)

    def test_all_assignment_roles_can_assign_first_timers(self):
        group = self.create_group()
        for index, role in enumerate(
            (
                UserRole.ADMIN,
                UserRole.COORDINATOR,
                UserRole.MEMBERSHIP_LEAD,
                UserRole.CALL_CENTRE_MEMBER,
            ),
            start=1,
        ):
            first_timer = self.create_first_timer(index=index)
            self.client.force_authenticate(self.users[role])
            response = self.client.post(
                reverse("cellgroups:assign-first-timer", args=[group.pk]),
                {"first_timer_reference": first_timer.reference},
                format="json",
            )

            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.assertTrue(response.data["assigned"])
            first_timer.follow_up.refresh_from_db()
            self.assertEqual(first_timer.follow_up.stage, FollowUpStage.ASSIGNED)
            self.assertEqual(first_timer.cell_member.current_cell, group)

    def test_leaders_cannot_assign_first_timers(self):
        group = self.create_group()
        first_timer = self.create_first_timer()
        url = reverse("cellgroups:assign-first-timer", args=[group.pk])

        for role in (UserRole.AREA_LEADER, UserRole.CELL_LEADER):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.post(
                    url,
                    {"first_timer_reference": first_timer.reference},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_same_cell_assignment_is_idempotent(self):
        group = self.create_group()
        first_timer = self.create_first_timer()
        self.assign(first_timer, group)
        membership = first_timer.cell_member.current_membership
        email_count = AssignmentEmail.objects.count()
        self.client.force_authenticate(self.users[UserRole.CALL_CENTRE_MEMBER])

        response = self.client.post(
            reverse("cellgroups:assign-first-timer", args=[group.pk]),
            {"first_timer_reference": first_timer.reference},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["assigned"])
        self.assertFalse(response.data["retention_restarted"])
        self.assertEqual(first_timer.cell_member.current_membership, membership)
        self.assertEqual(AssignmentEmail.objects.count(), email_count)

    def test_reassignment_preserves_history_and_restarts_retention(self):
        first_group = self.create_group(name="Grace Cell")
        second_group = self.create_group(
            name="Hope Cell",
            leader=self.other_cell,
            area_leader=self.other_area,
        )
        first_timer = self.create_first_timer()
        self.assign(first_timer, first_group)
        original = first_timer.cell_member.current_membership
        self.client.force_authenticate(self.users[UserRole.CALL_CENTRE_MEMBER])

        response = self.client.post(
            reverse("cellgroups:assign-first-timer", args=[second_group.pk]),
            {"first_timer_reference": first_timer.reference},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["reassigned"])
        self.assertTrue(response.data["retention_restarted"])
        original.refresh_from_db()
        self.assertIsNotNone(original.ended_at)
        self.assertEqual(first_timer.cell_member.memberships.count(), 2)
        self.assertEqual(first_timer.cell_member.current_cell, second_group)
        self.assertGreater(
            first_timer.cell_member.current_membership.retention_started_at,
            original.started_at,
        )
        self.assertEqual(
            set(
                first_timer.cell_member.current_membership.assignment_emails.values_list(
                    "recipient_id",
                    flat=True,
                )
            ),
            {self.other_cell.pk, self.other_area.pk},
        )

    def test_capacity_warning_never_blocks_assignment(self):
        group = self.create_group(capacity=1)
        first_timer = self.create_first_timer()
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        response = self.client.post(
            reverse("cellgroups:assign-first-timer", args=[group.pk]),
            {"first_timer_reference": first_timer.reference},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("reached its capacity", response.data["capacity_warning"])
        self.assertEqual(first_timer.cell_member.current_cell, group)

    def test_only_integration_roles_can_integrate_an_active_assigned_person(self):
        group = self.create_group()
        for index, role in enumerate(
            (
                UserRole.ADMIN,
                UserRole.COORDINATOR,
                UserRole.MEMBERSHIP_LEAD,
            ),
            start=10,
        ):
            first_timer = self.create_first_timer(index=index)
            self.assign(first_timer, group)
            self.client.force_authenticate(self.users[role])
            response = self.client.post(
                reverse(
                    "firsttimers:integrate",
                    args=[first_timer.reference],
                ),
                {},
                format="json",
            )

            self.assertEqual(response.status_code, status.HTTP_200_OK)
            first_timer.follow_up.refresh_from_db()
            self.assertEqual(first_timer.follow_up.stage, FollowUpStage.INTEGRATED)

        for index, role in enumerate(
            (
                UserRole.CALL_CENTRE_MEMBER,
                UserRole.AREA_LEADER,
                UserRole.CELL_LEADER,
            ),
            start=20,
        ):
            first_timer = self.create_first_timer(index=index)
            self.assign(first_timer, group)
            self.client.force_authenticate(self.users[role])
            response = self.client.post(
                reverse(
                    "firsttimers:integrate",
                    args=[first_timer.reference],
                ),
                {},
                format="json",
            )
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_roster_badge_flag_is_removed_after_integration(self):
        group = self.create_group()
        first_timer = self.create_first_timer()
        self.assign(first_timer, group)
        roster_url = reverse("cellgroups:members", args=[group.pk])
        self.client.force_authenticate(self.users[UserRole.CELL_LEADER])

        before = self.client.get(roster_url)
        self.assertTrue(before.data[0]["show_first_timer_badge"])

        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])
        integration = self.client.post(
            reverse(
                "firsttimers:integrate",
                args=[first_timer.reference],
            ),
            {},
            format="json",
        )
        self.assertEqual(integration.status_code, status.HTTP_200_OK)
        self.client.force_authenticate(self.users[UserRole.CELL_LEADER])
        after = self.client.get(roster_url)

        self.assertFalse(after.data[0]["show_first_timer_badge"])
        self.assertEqual(after.data[0]["source"], "first_timer")

    def test_integration_requires_active_current_membership(self):
        unassigned = self.create_first_timer(index=30)
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])
        unassigned_response = self.client.post(
            reverse(
                "firsttimers:integrate",
                args=[unassigned.reference],
            ),
            {},
            format="json",
        )

        assigned = self.create_first_timer(index=31)
        self.assign(assigned, self.create_group())
        assigned.cell_member.status = CellMemberStatus.INACTIVE
        assigned.cell_member.save(update_fields=("status",))
        inactive_response = self.client.post(
            reverse(
                "firsttimers:integrate",
                args=[assigned.reference],
            ),
            {},
            format="json",
        )

        self.assertEqual(
            unassigned_response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            inactive_response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_integrated_member_cannot_reenter_assignment_flow(self):
        first_timer = self.create_first_timer()
        first_group = self.create_group()
        second_group = self.create_group(name="Hope Cell")
        self.assign(first_timer, first_group)
        first_timer.follow_up.stage = FollowUpStage.INTEGRATED
        first_timer.follow_up.save(update_fields=("stage",))
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        response = self.client.post(
            reverse("cellgroups:assign-first-timer", args=[second_group.pk]),
            {"first_timer_reference": first_timer.reference},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(first_timer.cell_member.current_cell, first_group)


class AssignmentEmailAPITests(CellGroupAPIBase):
    def test_assignment_sends_to_unique_cell_and_area_leaders_after_commit(self):
        group = self.create_group()
        first_timer = self.create_first_timer()
        self.client.force_authenticate(self.users[UserRole.MEMBERSHIP_LEAD])

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                reverse("cellgroups:assign-first-timer", args=[group.pk]),
                {"first_timer_reference": first_timer.reference},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 2)
        self.assertEqual(AssignmentEmail.objects.count(), 2)
        self.assertEqual(
            set(AssignmentEmail.objects.values_list("status", flat=True)),
            {AssignmentEmailStatus.SENT},
        )
        self.assertEqual(
            {message.to[0] for message in mail.outbox},
            {
                self.users[UserRole.CELL_LEADER].email,
                self.users[UserRole.AREA_LEADER].email,
            },
        )

    def test_dual_area_and_cell_leader_receives_one_email(self):
        area = self.users[UserRole.AREA_LEADER]
        group = self.create_group(leader=area, area_leader=area)
        first_timer = self.create_first_timer()
        self.client.force_authenticate(self.users[UserRole.ADMIN])

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                reverse("cellgroups:assign-first-timer", args=[group.pk]),
                {"first_timer_reference": first_timer.reference},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(AssignmentEmail.objects.count(), 1)

    @patch(
        "cellgroups.services.EmailMultiAlternatives.send",
        side_effect=SMTPException("provider unavailable"),
    )
    def test_email_failure_does_not_rollback_and_remains_retryable(self, mocked_send):
        group = self.create_group(
            leader=self.users[UserRole.AREA_LEADER],
            area_leader=self.users[UserRole.AREA_LEADER],
        )
        first_timer = self.create_first_timer()
        self.client.force_authenticate(self.users[UserRole.CALL_CENTRE_MEMBER])

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                reverse("cellgroups:assign-first-timer", args=[group.pk]),
                {"first_timer_reference": first_timer.reference},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(first_timer.cell_member.current_cell, group)
        assignment_email = AssignmentEmail.objects.get()
        self.assertEqual(assignment_email.status, AssignmentEmailStatus.FAILED)
        self.assertEqual(assignment_email.attempt_count, 1)
        mocked_send.assert_called_once()

        with patch(
            "cellgroups.services.EmailMultiAlternatives.send",
            return_value=1,
        ):
            send_assignment_email(assignment_email.pk)
        assignment_email.refresh_from_db()
        self.assertEqual(assignment_email.status, AssignmentEmailStatus.SENT)
        self.assertEqual(assignment_email.attempt_count, 2)


class BulkTransferAPITests(CellGroupAPIBase):
    def test_area_leader_can_bulk_transfer_supervised_members(self):
        source = self.create_group(name="Source Cell")
        target = self.create_group(
            name="Target Cell",
            leader=self.other_cell,
            capacity=2,
        )
        existing = create_existing_cell_member(
            cell_group=source,
            name="Existing Member",
        )
        first_timer = self.create_first_timer()
        self.assign(first_timer, source)
        self.client.force_authenticate(self.users[UserRole.AREA_LEADER])

        response = self.client.post(
            reverse("cellgroups:transfer-members", args=[target.pk]),
            {"member_ids": [existing.pk, first_timer.cell_member.pk]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["transferred_count"], 2)
        self.assertEqual(existing.current_cell, target)
        self.assertEqual(first_timer.cell_member.current_cell, target)
        self.assertEqual(
            response.data["retention_restarted_references"],
            [str(first_timer.reference)],
        )
        self.assertIn("reached its capacity", response.data["capacity_warning"])

    def test_area_leader_cannot_transfer_from_an_unsupervised_cell(self):
        target = self.create_group(name="Target Cell")
        outside = self.create_group(
            name="Outside Cell",
            leader=self.other_cell,
            area_leader=self.other_area,
        )
        member = create_existing_cell_member(
            cell_group=outside,
            name="Outside Member",
        )
        self.client.force_authenticate(self.users[UserRole.AREA_LEADER])

        response = self.client.post(
            reverse("cellgroups:transfer-members", args=[target.pk]),
            {"member_ids": [member.pk]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(member.current_cell, outside)

    def test_cell_leader_cannot_use_bulk_transfer(self):
        target = self.create_group(name="Target Cell")
        self.client.force_authenticate(self.users[UserRole.CELL_LEADER])

        response = self.client.post(
            reverse("cellgroups:transfer-members", args=[target.pk]),
            {"member_ids": [999]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_invalid_bulk_selection_changes_nothing(self):
        source = self.create_group(name="Source Cell")
        target = self.create_group(name="Target Cell")
        member = create_existing_cell_member(
            cell_group=source,
            name="Existing Member",
        )
        self.client.force_authenticate(self.users[UserRole.COORDINATOR])

        response = self.client.post(
            reverse("cellgroups:transfer-members", args=[target.pk]),
            {"member_ids": [member.pk, 999999]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(member.current_cell, source)


class ScopedFollowUpAccessAPITests(CellGroupAPIBase):
    def test_current_cell_and_area_leaders_can_view_and_append_notes(self):
        group = self.create_group()
        first_timer = self.create_first_timer()
        self.assign(first_timer, group)
        list_url = reverse("firsttimers:list-create")
        note_url = reverse(
            "followup:note-create",
            args=[first_timer.follow_up.pk],
        )

        for role in (UserRole.CELL_LEADER, UserRole.AREA_LEADER):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                list_response = self.client.get(list_url)
                note_response = self.client.post(
                    note_url,
                    {"body": f"Note from {role}"},
                    format="json",
                )
                self.assertEqual(list_response.data["count"], 1)
                self.assertEqual(
                    note_response.status_code,
                    status.HTTP_201_CREATED,
                )

        self.client.force_authenticate(self.other_cell)
        self.assertEqual(self.client.get(list_url).data["count"], 0)
        self.assertEqual(
            self.client.post(
                note_url,
                {"body": "Out of scope"},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_reassignment_revokes_previous_leaders_and_grants_new_leaders(self):
        first = self.create_group(name="Grace Cell")
        second = self.create_group(
            name="Hope Cell",
            leader=self.other_cell,
            area_leader=self.other_area,
        )
        first_timer = self.create_first_timer()
        self.assign(first_timer, first)
        self.assign(
            first_timer,
            second,
            user=self.users[UserRole.CALL_CENTRE_MEMBER],
        )
        list_url = reverse("firsttimers:list-create")

        for user, expected_count in (
            (self.users[UserRole.CELL_LEADER], 0),
            (self.users[UserRole.AREA_LEADER], 0),
            (self.other_cell, 1),
            (self.other_area, 1),
        ):
            with self.subTest(user=user.username):
                self.client.force_authenticate(user)
                self.assertEqual(
                    self.client.get(list_url).data["count"],
                    expected_count,
                )

    def test_integrated_first_timer_leaves_cell_facing_follow_up_board(self):
        group = self.create_group()
        first_timer = self.create_first_timer()
        self.assign(first_timer, group)
        first_timer.follow_up.stage = FollowUpStage.INTEGRATED
        first_timer.follow_up.save(update_fields=("stage",))
        self.client.force_authenticate(self.users[UserRole.CELL_LEADER])

        response = self.client.get(reverse("firsttimers:list-create"))

        self.assertEqual(response.data["count"], 0)
