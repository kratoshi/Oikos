from datetime import date, datetime, time, timedelta

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.roles import UserRole
from cellgroups.models import (
    AttendanceRecord,
    AttendanceSubmission,
    CareCheckIn,
    CellGroup,
    CellMember,
    CellMemberSource,
    CellMemberStatus,
    CellMembership,
    MeetingDay,
    MembershipEndReason,
    MemberStatusTransition,
    MemberStatusTransitionSource,
)
from firsttimers.models import FirstTimer, IntakeSource
from followup.models import FollowUpRecord, FollowUpStage
from reports.services import build_report_summary

User = get_user_model()


class ReportingFixtureMixin:
    fixed_now = timezone.make_aware(datetime(2026, 7, 29, 12, 0))

    def setUp(self):
        super().setUp()
        self.users = {
            role: self.create_user(role, role)
            for role in UserRole.values
        }
        self.other_area_leader = self.create_user(
            UserRole.AREA_LEADER,
            "other-area",
        )
        self.other_cell_leader = self.create_user(
            UserRole.CELL_LEADER,
            "other-cell",
        )
        self.alpha = self.create_cell(
            "Alpha",
            self.users[UserRole.CELL_LEADER],
            self.users[UserRole.AREA_LEADER],
        )
        self.beta = self.create_cell(
            "Beta",
            self.other_cell_leader,
            self.other_area_leader,
        )

    @staticmethod
    def create_user(role, suffix):
        create = (
            User.objects.create_superuser
            if role == UserRole.ADMIN
            else User.objects.create_user
        )
        return create(
            username=f"report-{suffix}",
            email=f"report-{suffix}@example.org",
            password="StrongPass123!",
            role=role,
        )

    @staticmethod
    def create_cell(name, leader, area_leader):
        return CellGroup.objects.create(
            name=name,
            leader=leader,
            area_leader=area_leader,
            meeting_day=MeetingDay.WEDNESDAY,
            meeting_time=time(18, 0),
            location=f"{name} location",
        )

    @staticmethod
    def create_existing_membership(
        cell,
        name,
        *,
        member_status=CellMemberStatus.ACTIVE,
        started_at=None,
    ):
        member = CellMember.objects.create(
            name=name,
            phone="08000000000",
            source=CellMemberSource.EXISTING_MEMBER,
            status=member_status,
            joined_date=date(2025, 1, 1),
        )
        return CellMembership.objects.create(
            member=member,
            cell_group=cell,
            started_at=started_at or timezone.make_aware(
                datetime(2025, 1, 1, 12, 0)
            ),
        )

    def create_submission(self, cell, meeting_date, presence):
        submission = AttendanceSubmission.objects.create(
            cell_group=cell,
            meeting_date=meeting_date,
            meeting_at=timezone.make_aware(
                datetime.combine(meeting_date, time(18, 0))
            ),
            submitted_by=self.users[UserRole.ADMIN],
            last_updated_by=self.users[UserRole.ADMIN],
        )
        AttendanceRecord.objects.bulk_create(
            [
                AttendanceRecord(
                    submission=submission,
                    membership=membership,
                    present=present,
                    recorded_by=self.users[UserRole.ADMIN],
                )
                for membership, present in presence
            ]
        )
        return submission


class FirstTimerMetricTests(ReportingFixtureMixin, TestCase):
    def setUp(self):
        super().setUp()
        self.first_timers = {}
        self.create_first_timer(
            "current-integrated-alpha",
            date(2026, 7, 5),
            FollowUpStage.INTEGRATED,
            cell=self.alpha,
            retained=True,
        )
        self.create_first_timer(
            "current-integrated-beta",
            date(2026, 7, 12),
            FollowUpStage.INTEGRATED,
            cell=self.beta,
        )
        self.create_first_timer(
            "current-new-alpha",
            date(2026, 7, 19),
            FollowUpStage.NEW,
            cell=self.alpha,
            stage_changed_at=self.fixed_now - timedelta(days=7),
        )
        self.create_first_timer(
            "current-contacted-unassigned",
            date(2026, 7, 26),
            FollowUpStage.CONTACTED,
            stage_changed_at=self.fixed_now - timedelta(days=6, hours=23),
        )
        self.create_first_timer(
            "previous-integrated-alpha",
            date(2026, 6, 4),
            FollowUpStage.INTEGRATED,
            cell=self.alpha,
            retained=True,
        )
        self.create_first_timer(
            "previous-new-beta",
            date(2026, 6, 18),
            FollowUpStage.NEW,
            cell=self.beta,
            stage_changed_at=self.fixed_now - timedelta(days=8),
        )
        self.create_first_timer(
            "old-integrated-alpha",
            date(2026, 4, 9),
            FollowUpStage.INTEGRATED,
            cell=self.alpha,
        )
        self.create_first_timer(
            "old-assigned-beta",
            date(2026, 3, 2),
            FollowUpStage.ASSIGNED,
            cell=self.beta,
            old_retained_cell=self.alpha,
        )

    def create_first_timer(
        self,
        key,
        service_date,
        stage,
        *,
        cell=None,
        retained=False,
        stage_changed_at=None,
        old_retained_cell=None,
    ):
        first_timer = FirstTimer.objects.create(
            name=key.replace("-", " ").title(),
            phone=f"080{len(self.first_timers):08d}",
            service_date=service_date,
            intake_source=IntakeSource.PUBLIC_USHER,
        )
        follow_up = FollowUpRecord.objects.create(
            first_timer=first_timer,
            stage=stage,
        )
        if stage_changed_at is not None:
            FollowUpRecord.objects.filter(pk=follow_up.pk).update(
                stage_changed_at=stage_changed_at
            )
        if cell is not None:
            member = CellMember.objects.create(
                name=first_timer.name,
                phone=first_timer.phone,
                source=CellMemberSource.FIRST_TIMER,
                first_timer=first_timer,
                joined_date=service_date,
            )
            if old_retained_cell is not None:
                old_membership = CellMembership.objects.create(
                    member=member,
                    cell_group=old_retained_cell,
                    started_at=self.fixed_now - timedelta(days=100),
                    ended_at=self.fixed_now - timedelta(days=50),
                    ended_reason=MembershipEndReason.TRANSFERRED,
                    ended_by=self.users[UserRole.ADMIN],
                    retained_at=self.fixed_now - timedelta(days=60),
                )
                self.assertIsNotNone(old_membership.retained_at)
            CellMembership.objects.create(
                member=member,
                cell_group=cell,
                started_at=self.fixed_now - timedelta(days=40),
                retained_at=(
                    self.fixed_now - timedelta(days=5) if retained else None
                ),
            )
        self.first_timers[key] = first_timer
        return first_timer

    def test_church_first_timer_metrics_are_exact(self):
        summary = build_report_summary(
            user=self.users[UserRole.ADMIN],
            now=self.fixed_now,
        )
        metrics = summary["first_timers"]

        self.assertEqual(metrics["this_month_count"], 4)
        self.assertEqual(metrics["previous_month_count"], 2)
        self.assertEqual(metrics["overdue_follow_ups"], 2)
        self.assertEqual(
            {item["stage"]: item["count"] for item in metrics["funnel"]},
            {
                FollowUpStage.NEW: 2,
                FollowUpStage.CONTACTED: 1,
                FollowUpStage.VISITED_CALLED: 0,
                FollowUpStage.ASSIGNED: 1,
                FollowUpStage.INTEGRATED: 4,
                FollowUpStage.INACTIVE: 0,
            },
        )
        self.assertEqual(
            metrics["conversion"]["monthly"]["current"],
            {"numerator": 2, "denominator": 4, "percentage": 50.0},
        )
        self.assertEqual(
            metrics["conversion"]["monthly"]["previous"],
            {"numerator": 1, "denominator": 2, "percentage": 50.0},
        )
        self.assertEqual(
            metrics["conversion"]["monthly"]["change_percentage_points"],
            0.0,
        )
        self.assertEqual(
            metrics["conversion"]["all_time"],
            {"numerator": 4, "denominator": 8, "percentage": 50.0},
        )
        self.assertEqual(
            metrics["retention"],
            {"numerator": 2, "denominator": 7, "percentage": 28.6},
        )

    def test_area_and_cell_leader_metrics_use_current_cell_scope(self):
        for role in (UserRole.AREA_LEADER, UserRole.CELL_LEADER):
            with self.subTest(role=role):
                metrics = build_report_summary(
                    user=self.users[role],
                    now=self.fixed_now,
                )["first_timers"]
                self.assertEqual(metrics["this_month_count"], 2)
                self.assertEqual(metrics["previous_month_count"], 1)
                self.assertEqual(metrics["overdue_follow_ups"], 1)
                self.assertEqual(
                    metrics["conversion"]["all_time"],
                    {
                        "numerator": 3,
                        "denominator": 4,
                        "percentage": 75.0,
                    },
                )
                self.assertEqual(
                    metrics["retention"],
                    {
                        "numerator": 2,
                        "denominator": 4,
                        "percentage": 50.0,
                    },
                )

    def test_call_centre_gets_pipeline_counts_without_reporting_rates(self):
        metrics = build_report_summary(
            user=self.users[UserRole.CALL_CENTRE_MEMBER],
            now=self.fixed_now,
        )["first_timers"]

        self.assertEqual(metrics["this_month_count"], 4)
        self.assertEqual(metrics["overdue_follow_ups"], 2)
        self.assertNotIn("conversion", metrics)
        self.assertNotIn("retention", metrics)

    def test_empty_denominators_return_null_percentages(self):
        empty_leader = self.create_user(UserRole.CELL_LEADER, "empty-cell")
        summary = build_report_summary(
            user=empty_leader,
            now=self.fixed_now,
        )

        self.assertEqual(
            summary["first_timers"]["conversion"]["monthly"]["current"],
            {"numerator": 0, "denominator": 0, "percentage": None},
        )
        self.assertIsNone(
            summary["cell_ministry"]["attendance"]["weekly"]["percentage"]
        )


class CellMinistryMetricTests(ReportingFixtureMixin, TestCase):
    def setUp(self):
        super().setUp()
        self.seed_cell_ministry_data()

    def seed_cell_ministry_data(self):
        old_membership = self.create_existing_membership(
            self.beta,
            "Ada Recent Historical",
            member_status=CellMemberStatus.AT_RISK,
            started_at=self.fixed_now - timedelta(days=200),
        )
        old_membership.ended_at = self.fixed_now - timedelta(days=2)
        old_membership.ended_reason = MembershipEndReason.TRANSFERRED
        old_membership.ended_by = self.users[UserRole.ADMIN]
        old_membership.save(
            update_fields=("ended_at", "ended_reason", "ended_by")
        )
        self.ada = CellMembership.objects.create(
            member=old_membership.member,
            cell_group=self.alpha,
            started_at=self.fixed_now - timedelta(days=2),
        )
        self.bola = self.create_existing_membership(
            self.alpha,
            "Bola Old Checkin",
            member_status=CellMemberStatus.CRITICAL,
        )
        self.chidi = self.create_existing_membership(
            self.alpha,
            "Chidi Never Checked",
            member_status=CellMemberStatus.CRITICAL,
        )
        self.dara = self.create_existing_membership(
            self.alpha,
            "Dara Recovered",
        )
        self.eni = self.create_existing_membership(
            self.beta,
            "Eni Recent",
            member_status=CellMemberStatus.AT_RISK,
        )
        self.femi = self.create_existing_membership(
            self.beta,
            "Femi Inactive",
            member_status=CellMemberStatus.INACTIVE,
        )

        CareCheckIn.objects.create(
            membership=old_membership,
            checked_in_by=self.users[UserRole.ADMIN],
            check_in_date=date(2026, 7, 24),
            notes="Recent care before transfer",
            member_status_at_time=CellMemberStatus.AT_RISK,
        )
        CareCheckIn.objects.create(
            membership=self.bola,
            checked_in_by=self.users[UserRole.ADMIN],
            check_in_date=date(2026, 7, 9),
            notes="Older care",
            member_status_at_time=CellMemberStatus.CRITICAL,
        )
        CareCheckIn.objects.create(
            membership=self.bola,
            checked_in_by=self.users[UserRole.ADMIN],
            check_in_date=date(2026, 7, 27),
            notes="Deleted recent care",
            member_status_at_time=CellMemberStatus.CRITICAL,
            deleted_at=self.fixed_now,
            deleted_by=self.users[UserRole.ADMIN],
        )
        CareCheckIn.objects.create(
            membership=self.eni,
            checked_in_by=self.other_area_leader,
            check_in_date=date(2026, 7, 20),
            notes="Recent care",
            member_status_at_time=CellMemberStatus.AT_RISK,
        )

        alpha_presence = [self.ada, self.bola, self.chidi, self.dara]
        beta_presence = [self.eni, self.femi]
        self.create_submission(
            self.alpha,
            date(2026, 7, 27),
            list(zip(alpha_presence, (True, True, False, False))),
        )
        self.create_submission(
            self.beta,
            date(2026, 7, 27),
            list(zip(beta_presence, (True, False))),
        )
        self.create_submission(
            self.beta,
            date(2026, 7, 29),
            list(zip(beta_presence, (True, True))),
        )
        for meeting_date in (
            date(2026, 7, 6),
            date(2026, 7, 13),
            date(2026, 7, 20),
        ):
            self.create_submission(
                self.alpha,
                meeting_date,
                list(zip(alpha_presence, (True, False, False, False))),
            )
            self.create_submission(
                self.beta,
                meeting_date,
                list(zip(beta_presence, (False, False))),
            )

        self.create_transition(
            self.ada.member,
            CellMemberStatus.ACTIVE,
            CellMemberStatus.AT_RISK,
            self.fixed_now - timedelta(days=1),
        )
        self.create_transition(
            self.bola.member,
            CellMemberStatus.AT_RISK,
            CellMemberStatus.CRITICAL,
            self.fixed_now - timedelta(hours=12),
        )
        self.create_transition(
            self.dara.member,
            CellMemberStatus.CRITICAL,
            CellMemberStatus.ACTIVE,
            self.fixed_now - timedelta(hours=6),
        )
        self.create_transition(
            self.femi.member,
            CellMemberStatus.INACTIVE,
            CellMemberStatus.ACTIVE,
            self.fixed_now - timedelta(hours=5),
        )
        self.create_transition(
            self.eni.member,
            CellMemberStatus.ACTIVE,
            CellMemberStatus.AT_RISK,
            self.fixed_now - timedelta(days=10),
        )

    def create_transition(self, member, old_status, new_status, changed_at):
        return MemberStatusTransition.objects.create(
            member=member,
            old_status=old_status,
            new_status=new_status,
            source=MemberStatusTransitionSource.MANUAL,
            changed_by=self.users[UserRole.ADMIN],
            changed_at=changed_at,
        )

    def test_church_cell_metrics_are_weighted_and_exact(self):
        metrics = build_report_summary(
            user=self.users[UserRole.ADMIN],
            now=self.fixed_now,
        )["cell_ministry"]

        self.assertEqual(metrics["current_status"], {"at_risk": 2, "critical": 2})
        self.assertEqual(
            metrics["attendance"]["weekly"],
            {"numerator": 5, "denominator": 8, "percentage": 62.5},
        )
        self.assertEqual(
            metrics["attendance"]["trailing_four_weeks"],
            {"numerator": 8, "denominator": 26, "percentage": 30.8},
        )
        self.assertEqual(
            metrics["welfare_check_in_completion"],
            {"numerator": 2, "denominator": 4, "percentage": 50.0},
        )

        by_cell = {cell["name"]: cell for cell in metrics["cells"]}
        self.assertEqual(by_cell["Alpha"]["current_member_count"], 4)
        self.assertEqual(
            by_cell["Alpha"]["weekly_attendance"],
            {"numerator": 2, "denominator": 4, "percentage": 50.0},
        )
        self.assertEqual(
            by_cell["Alpha"]["trailing_four_week_attendance"],
            {"numerator": 5, "denominator": 16, "percentage": 31.2},
        )
        self.assertEqual(
            by_cell["Alpha"]["welfare_check_in_completion"],
            {"numerator": 1, "denominator": 3, "percentage": 33.3},
        )
        self.assertEqual(by_cell["Beta"]["current_member_count"], 2)
        self.assertEqual(
            by_cell["Beta"]["weekly_attendance"],
            {"numerator": 3, "denominator": 4, "percentage": 75.0},
        )

    def test_welfare_uses_historical_memberships_and_ignores_deleted_records(self):
        metrics = build_report_summary(
            user=self.users[UserRole.ADMIN],
            now=self.fixed_now,
        )["cell_ministry"]

        attention = metrics["needs_attention"]
        self.assertEqual(
            [item["member_name"] for item in attention],
            ["Chidi Never Checked", "Bola Old Checkin"],
        )
        self.assertIsNone(attention[0]["last_check_in_date"])
        self.assertEqual(attention[1]["last_check_in_date"], date(2026, 7, 9))
        self.assertEqual(attention[1]["days_since_last_check_in"], 20)
        self.assertNotIn(
            self.ada.member_id,
            {item["member_id"] for item in attention},
        )

    def test_status_events_use_current_cell_and_exclude_reactivation(self):
        metrics = build_report_summary(
            user=self.users[UserRole.ADMIN],
            now=self.fixed_now,
        )["cell_ministry"]

        self.assertEqual(
            [
                event["member_name"]
                for event in metrics["status_changes"]["newly_at_risk"]
            ],
            ["Ada Recent Historical"],
        )
        self.assertEqual(
            metrics["status_changes"]["newly_at_risk"][0]["cell_group"]["name"],
            "Alpha",
        )
        self.assertEqual(
            [
                event["member_name"]
                for event in metrics["status_changes"]["newly_critical"]
            ],
            ["Bola Old Checkin"],
        )
        self.assertEqual(
            [
                event["member_name"]
                for event in metrics["status_changes"]["recovered_to_active"]
            ],
            ["Dara Recovered"],
        )

    def test_area_and_cell_leader_never_receive_other_cell_data(self):
        for role in (UserRole.AREA_LEADER, UserRole.CELL_LEADER):
            with self.subTest(role=role):
                summary = build_report_summary(
                    user=self.users[role],
                    now=self.fixed_now,
                )
                metrics = summary["cell_ministry"]
                self.assertEqual(summary["scope"]["cell_group_ids"], [self.alpha.id])
                self.assertEqual(
                    [cell["name"] for cell in metrics["cells"]],
                    ["Alpha"],
                )
                self.assertEqual(
                    metrics["attendance"]["weekly"],
                    {"numerator": 2, "denominator": 4, "percentage": 50.0},
                )
                names = {
                    item["member_name"] for item in metrics["needs_attention"]
                }
                self.assertNotIn("Eni Recent", names)
                self.assertNotIn("Femi Inactive", names)

    def test_query_count_is_constant_as_rosters_grow(self):
        with CaptureQueriesContext(connection) as initial_queries:
            build_report_summary(
                user=self.users[UserRole.ADMIN],
                now=self.fixed_now,
            )
        initial_count = len(initial_queries)

        for index in range(25):
            self.create_existing_membership(
                self.alpha,
                f"Scale Member {index:02d}",
            )
        with CaptureQueriesContext(connection) as scaled_queries:
            build_report_summary(
                user=self.users[UserRole.ADMIN],
                now=self.fixed_now,
            )

        self.assertEqual(len(scaled_queries), initial_count)
        self.assertLessEqual(initial_count, 9)


class ReportSummaryAPITests(ReportingFixtureMixin, APITestCase):
    url = reverse("reports:summary")

    def setUp(self):
        super().setUp()
        self.create_existing_membership(self.alpha, "Alpha Scoped Member")
        self.create_existing_membership(self.beta, "Femi Inactive")

    def test_authentication_and_active_account_are_required(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

        inactive_admin = self.create_user(UserRole.ADMIN, "inactive-admin")
        inactive_admin.is_active = False
        inactive_admin.save(update_fields=("is_active",))
        self.client.force_authenticate(inactive_admin)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_every_role_gets_its_server_enforced_response_shape(self):
        expectations = {
            UserRole.ADMIN: ("church", True, True),
            UserRole.COORDINATOR: ("church", True, True),
            UserRole.AREA_LEADER: ("area", True, True),
            UserRole.CELL_LEADER: ("cell_leader", True, True),
            UserRole.MEMBERSHIP_LEAD: ("first_timer_ministry", False, True),
            UserRole.CALL_CENTRE_MEMBER: ("pipeline", False, False),
        }
        for role, (level, has_cells, has_rates) in expectations.items():
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.get(self.url)
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(response.data["scope"]["level"], level)
                self.assertEqual("cell_ministry" in response.data, has_cells)
                self.assertEqual(
                    "conversion" in response.data["first_timers"],
                    has_rates,
                )
                self.assertEqual(
                    "retention" in response.data["first_timers"],
                    has_rates,
                )

    def test_area_and_cell_leader_api_responses_do_not_leak_other_cells(self):
        for role in (UserRole.AREA_LEADER, UserRole.CELL_LEADER):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                response = self.client.get(self.url)
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(
                    response.data["scope"]["cell_group_ids"],
                    [self.alpha.id],
                )
                self.assertEqual(
                    [cell["id"] for cell in response.data["cell_ministry"]["cells"]],
                    [self.alpha.id],
                )
                self.assertNotIn("Beta", str(response.data))
                self.assertNotIn("Femi Inactive", str(response.data))

    def test_fixed_endpoint_rejects_unsupported_filters(self):
        self.client.force_authenticate(self.users[UserRole.ADMIN])
        response = self.client.get(self.url, {"cell_group_id": self.alpha.id})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("cell_group_id", response.data)

    def test_response_periods_are_explicit_and_lagos_based(self):
        self.client.force_authenticate(self.users[UserRole.ADMIN])
        with self.settings(TIME_ZONE="Africa/Lagos"):
            response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["periods"]["timezone"], "Africa/Lagos")
        self.assertEqual(
            set(response.data["periods"]),
            {
                "timezone",
                "as_of",
                "week_start",
                "week_end",
                "four_week_start",
                "welfare_window_start",
                "current_month_start",
                "previous_month_start",
            },
        )
