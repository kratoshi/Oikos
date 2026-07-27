from datetime import datetime, time, timedelta
from io import StringIO
from smtplib import SMTPException
from unittest.mock import patch

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.roles import UserRole
from cellgroups.models import (
    AttendanceSubmission,
    CellMembership,
    CellMemberStatus,
    MeetingDay,
    Notification,
    NotificationEmail,
    NotificationEmailStatus,
    NotificationType,
)
from cellgroups.services import (
    create_cell_group,
    create_existing_cell_member,
    send_notification_email,
    submit_cell_attendance,
    transfer_members_to_cell,
)


class NotificationTestMixin:
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.admin_user = User.objects.create_superuser(
            username="notification-admin",
            email="notification-admin@example.org",
            password=None,
        )
        cls.coordinator = User.objects.create_user(
            username="notification-coordinator",
            email="notification-coordinator@example.org",
            password=None,
            role=UserRole.COORDINATOR,
        )
        cls.second_coordinator = User.objects.create_user(
            username="notification-coordinator-two",
            email="notification-coordinator-two@example.org",
            password=None,
            role=UserRole.COORDINATOR,
        )
        cls.inactive_coordinator = User.objects.create_user(
            username="notification-inactive-coordinator",
            email="notification-inactive-coordinator@example.org",
            password=None,
            role=UserRole.COORDINATOR,
            is_active=False,
        )
        cls.cell_leader = User.objects.create_user(
            username="notification-cell",
            email="notification-cell@example.org",
            password=None,
            role=UserRole.CELL_LEADER,
        )
        cls.area_leader = User.objects.create_user(
            username="notification-area",
            email="notification-area@example.org",
            password=None,
            role=UserRole.AREA_LEADER,
        )
        cls.other_cell_leader = User.objects.create_user(
            username="notification-other-cell",
            email="notification-other-cell@example.org",
            password=None,
            role=UserRole.CELL_LEADER,
        )
        cls.other_area_leader = User.objects.create_user(
            username="notification-other-area",
            email="notification-other-area@example.org",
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

    def create_member(self, group, name="Ada Member"):
        member = create_existing_cell_member(
            cell_group=group,
            name=name,
        )
        started_at = timezone.make_aware(
            datetime.combine(
                timezone.localdate() - timedelta(days=30),
                group.meeting_time,
            ),
            timezone.get_current_timezone(),
        )
        CellMembership.objects.filter(
            pk=member.current_membership.pk
        ).update(started_at=started_at)
        return member

    def submit_states(self, *, group, member, states, start_date=None):
        start_date = start_date or timezone.localdate() - timedelta(days=10)
        for offset, present in enumerate(states):
            submit_cell_attendance(
                cell_group=group,
                meeting_date=start_date + timedelta(days=offset),
                present_member_ids=[member.pk] if present else [],
                submitted_by=self.cell_leader,
            )
        member.refresh_from_db()
        return member

    def expected_recipient_ids(self):
        return {
            self.admin_user.pk,
            self.coordinator.pk,
            self.second_coordinator.pk,
            self.cell_leader.pk,
            self.area_leader.pk,
        }


class NotificationModelAndServiceTests(NotificationTestMixin, TestCase):
    def setUp(self):
        self.group = self.create_group()
        self.member = self.create_member(self.group)

    def test_at_risk_transition_creates_unique_notifications_and_sends_after_commit(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.submit_states(
                group=self.group,
                member=self.member,
                states=[False, False, False],
            )

        notifications = Notification.objects.select_related(
            "status_transition"
        )
        self.assertEqual(self.member.status, CellMemberStatus.AT_RISK)
        self.assertEqual(notifications.count(), 5)
        self.assertEqual(
            set(notifications.values_list("recipient_id", flat=True)),
            self.expected_recipient_ids(),
        )
        self.assertFalse(
            notifications.filter(recipient=self.other_cell_leader).exists()
        )
        self.assertFalse(
            notifications.filter(recipient=self.other_area_leader).exists()
        )
        self.assertFalse(
            notifications.filter(recipient=self.inactive_coordinator).exists()
        )
        self.assertEqual(
            set(notifications.values_list("notification_type", flat=True)),
            {NotificationType.STATUS_AT_RISK},
        )
        self.assertEqual(len(mail.outbox), 5)
        self.assertEqual(NotificationEmail.objects.count(), 5)
        self.assertEqual(
            set(NotificationEmail.objects.values_list("status", flat=True)),
            {NotificationEmailStatus.SENT},
        )

    def test_area_leader_who_leads_the_cell_receives_only_one_alert(self):
        group = self.create_group(
            name="Area-Led Cell",
            leader=self.area_leader,
            area_leader=self.area_leader,
        )
        member = self.create_member(group, name="Area-Led Member")

        self.submit_states(
            group=group,
            member=member,
            states=[False, False, False],
        )

        self.assertEqual(Notification.objects.count(), 4)
        self.assertEqual(
            Notification.objects.filter(recipient=self.area_leader).count(),
            1,
        )

    def test_critical_is_new_alert_and_unchanged_recomputations_do_not_duplicate(self):
        self.submit_states(
            group=self.group,
            member=self.member,
            states=[False] * 7,
        )

        self.assertEqual(self.member.status, CellMemberStatus.CRITICAL)
        self.assertEqual(Notification.objects.count(), 10)
        self.assertEqual(
            Notification.objects.filter(
                notification_type=NotificationType.STATUS_AT_RISK
            ).count(),
            5,
        )
        self.assertEqual(
            Notification.objects.filter(
                notification_type=NotificationType.STATUS_CRITICAL
            ).count(),
            5,
        )
        self.assertEqual(
            self.member.status_transitions.count(),
            2,
        )

    def test_recovery_has_no_alert_but_genuine_reentry_does(self):
        self.submit_states(
            group=self.group,
            member=self.member,
            states=[False, False, False, True, False, False, False],
        )

        self.assertEqual(self.member.status, CellMemberStatus.AT_RISK)
        self.assertEqual(Notification.objects.count(), 10)
        self.assertEqual(
            list(
                self.member.status_transitions.values_list(
                    "new_status",
                    flat=True,
                )
            ),
            [
                CellMemberStatus.AT_RISK,
                CellMemberStatus.ACTIVE,
                CellMemberStatus.AT_RISK,
            ],
        )

    def test_historical_attendance_after_transfer_notifies_current_leaders(self):
        start_date = timezone.localdate() - timedelta(days=10)
        self.submit_states(
            group=self.group,
            member=self.member,
            states=[False, False],
            start_date=start_date,
        )
        new_group = self.create_group(
            name="New Responsibility Cell",
            leader=self.other_cell_leader,
            area_leader=self.other_area_leader,
        )
        transfer_members_to_cell(
            members=[self.member],
            target_cell=new_group,
            transferred_by=self.admin_user,
        )

        submit_cell_attendance(
            cell_group=self.group,
            meeting_date=start_date + timedelta(days=2),
            present_member_ids=[],
            submitted_by=self.admin_user,
        )

        self.member.refresh_from_db()
        self.assertEqual(self.member.status, CellMemberStatus.AT_RISK)
        self.assertEqual(
            set(Notification.objects.values_list("cell_group_id", flat=True)),
            {new_group.pk},
        )
        recipient_ids = set(
            Notification.objects.values_list("recipient_id", flat=True)
        )
        self.assertIn(self.other_cell_leader.pk, recipient_ids)
        self.assertIn(self.other_area_leader.pk, recipient_ids)
        self.assertNotIn(self.cell_leader.pk, recipient_ids)
        self.assertNotIn(self.area_leader.pk, recipient_ids)
        transition = Notification.objects.first().status_transition
        self.assertEqual(
            transition.attendance_submission.cell_group,
            self.group,
        )

    def test_notification_persistence_failure_rolls_back_threshold_submission(self):
        start_date = timezone.localdate() - timedelta(days=5)
        self.submit_states(
            group=self.group,
            member=self.member,
            states=[False, False],
            start_date=start_date,
        )

        with patch(
            "cellgroups.services.NotificationEmail.objects.get_or_create",
            side_effect=IntegrityError("forced outbox failure"),
        ), self.assertRaisesMessage(IntegrityError, "forced outbox failure"):
            submit_cell_attendance(
                cell_group=self.group,
                meeting_date=start_date + timedelta(days=2),
                present_member_ids=[],
                submitted_by=self.cell_leader,
            )

        self.member.refresh_from_db()
        self.assertEqual(self.member.status, CellMemberStatus.ACTIVE)
        self.assertEqual(AttendanceSubmission.objects.count(), 2)
        self.assertFalse(self.member.status_transitions.exists())
        self.assertFalse(Notification.objects.exists())
        self.assertFalse(NotificationEmail.objects.exists())

    @patch(
        "cellgroups.services.EmailMultiAlternatives.send",
        side_effect=SMTPException("provider unavailable"),
    )
    def test_email_failure_does_not_rollback_status_or_notifications(self, mocked_send):
        with self.captureOnCommitCallbacks(execute=True):
            self.submit_states(
                group=self.group,
                member=self.member,
                states=[False, False, False],
            )

        self.assertEqual(self.member.status, CellMemberStatus.AT_RISK)
        self.assertEqual(Notification.objects.count(), 5)
        self.assertEqual(NotificationEmail.objects.count(), 5)
        self.assertEqual(
            set(NotificationEmail.objects.values_list("status", flat=True)),
            {NotificationEmailStatus.FAILED},
        )
        self.assertEqual(
            set(
                NotificationEmail.objects.values_list(
                    "attempt_count",
                    flat=True,
                )
            ),
            {1},
        )
        self.assertEqual(mocked_send.call_count, 5)

    def test_retry_command_respects_limit_and_sent_delivery_is_idempotent(self):
        with patch(
            "cellgroups.services.EmailMultiAlternatives.send",
            side_effect=SMTPException("provider unavailable"),
        ), self.captureOnCommitCallbacks(execute=True):
            self.submit_states(
                group=self.group,
                member=self.member,
                states=[False, False, False],
            )

        output = StringIO()
        with patch(
            "cellgroups.services.EmailMultiAlternatives.send",
            return_value=1,
        ):
            call_command(
                "retry_notification_emails",
                limit=2,
                stdout=output,
            )

        self.assertEqual(
            NotificationEmail.objects.filter(
                status=NotificationEmailStatus.SENT
            ).count(),
            2,
        )
        self.assertEqual(
            NotificationEmail.objects.filter(
                status=NotificationEmailStatus.FAILED
            ).count(),
            3,
        )
        self.assertIn("2 sent, 0 failed", output.getvalue())

        sent_email = NotificationEmail.objects.filter(
            status=NotificationEmailStatus.SENT
        ).first()
        original_attempt_count = sent_email.attempt_count
        with patch(
            "cellgroups.services.EmailMultiAlternatives.send"
        ) as mocked_send:
            send_notification_email(sent_email.pk)
        sent_email.refresh_from_db()
        mocked_send.assert_not_called()
        self.assertEqual(sent_email.attempt_count, original_attempt_count)

    def test_email_rendering_failure_is_recorded_for_retry(self):
        self.submit_states(
            group=self.group,
            member=self.member,
            states=[False, False, False],
        )
        notification_email = NotificationEmail.objects.first()

        with patch(
            "cellgroups.services.render_to_string",
            side_effect=RuntimeError("template unavailable"),
        ):
            result = send_notification_email(notification_email.pk)

        self.assertEqual(result.status, NotificationEmailStatus.FAILED)
        self.assertEqual(result.attempt_count, 1)
        self.assertIn("template unavailable", result.last_error)

    def test_retry_command_rejects_non_positive_limit(self):
        with self.assertRaisesMessage(
            CommandError,
            "--limit must be at least 1.",
        ):
            call_command("retry_notification_emails", limit=0)

    def test_model_constraints_and_read_only_admin_registration(self):
        self.submit_states(
            group=self.group,
            member=self.member,
            states=[False, False, False],
        )
        notification = Notification.objects.first()
        notification.is_read = True
        with self.assertRaises(ValidationError):
            notification.full_clean()

        valid = Notification.objects.first()
        with self.assertRaises(IntegrityError), transaction.atomic():
            Notification.objects.create(
                recipient=valid.recipient,
                cell_member=valid.cell_member,
                cell_group=valid.cell_group,
                status_transition=valid.status_transition,
                notification_type=valid.notification_type,
                message=valid.message,
            )

        for model in (Notification, NotificationEmail):
            with self.subTest(model=model.__name__):
                self.assertIn(model, admin.site._registry)
                model_admin = admin.site._registry[model]
                self.assertFalse(model_admin.has_add_permission(request=None))
                self.assertFalse(model_admin.has_change_permission(request=None))
                self.assertFalse(model_admin.has_delete_permission(request=None))


class NotificationAPITests(NotificationTestMixin, APITestCase):
    def setUp(self):
        self.group = self.create_group()
        self.member = self.create_member(self.group)
        self.submit_states(
            group=self.group,
            member=self.member,
            states=[False, False, False],
        )
        self.list_url = reverse("notifications:list")

    def test_list_is_user_scoped_and_returns_unread_count_and_delivery_status(self):
        self.client.force_authenticate(self.cell_leader)
        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["unread_count"], 1)
        self.assertEqual(len(response.data["notifications"]), 1)
        item = response.data["notifications"][0]
        self.assertEqual(item["notification_type"], NotificationType.STATUS_AT_RISK)
        self.assertEqual(item["cell_member"]["id"], self.member.pk)
        self.assertEqual(item["cell_group"]["id"], self.group.pk)
        self.assertEqual(
            item["email_delivery_status"],
            NotificationEmailStatus.PENDING,
        )

        self.client.force_authenticate(self.other_cell_leader)
        unrelated = self.client.get(self.list_url)
        self.assertEqual(unrelated.status_code, status.HTTP_200_OK)
        self.assertEqual(unrelated.data["unread_count"], 0)
        self.assertEqual(unrelated.data["notifications"], [])

    def test_mark_read_is_idempotent_and_updates_unread_count(self):
        notification = Notification.objects.get(recipient=self.cell_leader)
        detail_url = reverse("notifications:detail", args=[notification.pk])
        self.client.force_authenticate(self.cell_leader)

        first = self.client.patch(
            detail_url,
            {"is_read": True},
            format="json",
        )
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertTrue(first.data["is_read"])
        self.assertIsNotNone(first.data["read_at"])
        first_read_at = first.data["read_at"]

        second = self.client.patch(
            detail_url,
            {"is_read": True},
            format="json",
        )
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(second.data["read_at"], first_read_at)
        self.assertEqual(self.client.get(self.list_url).data["unread_count"], 0)

    def test_mark_read_rejects_false_unknown_fields_and_other_users(self):
        notification = Notification.objects.get(recipient=self.cell_leader)
        detail_url = reverse("notifications:detail", args=[notification.pk])
        self.client.force_authenticate(self.cell_leader)

        self.assertEqual(
            self.client.patch(
                detail_url,
                {"is_read": False},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.patch(
                detail_url,
                {"is_read": True, "recipient": self.cell_leader.pk},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        self.client.force_authenticate(self.other_cell_leader)
        self.assertEqual(
            self.client.patch(
                detail_url,
                {"is_read": True},
                format="json",
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        notification.refresh_from_db()
        self.assertFalse(notification.is_read)

    def test_notifications_require_authentication(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.get(self.list_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )


class PhaseFourFullLoopAPITests(NotificationTestMixin, APITestCase):
    def setUp(self):
        self.group = self.create_group(name="Full Loop Cell")
        self.member = self.create_member(self.group, name="Full Loop Member")
        self.attendance_url = reverse(
            "cellgroups:attendance",
            args=[self.group.pk],
        )
        self.notification_url = reverse("notifications:list")
        self.check_in_url = reverse(
            "cellmembers:checkins",
            args=[self.member.pk],
        )
        self.activity_url = reverse(
            "cellmembers:activity",
            args=[self.member.pk],
        )

    def test_absence_to_alert_to_welfare_checkin_full_api_loop(self):
        self.client.force_authenticate(self.cell_leader)
        start_date = timezone.localdate() - timedelta(days=5)
        last_attendance = None
        for offset in range(3):
            last_attendance = self.client.post(
                self.attendance_url,
                {
                    "meeting_date": (
                        start_date + timedelta(days=offset)
                    ).isoformat(),
                    "present_member_ids": [],
                },
                format="json",
            )
            self.assertIn(
                last_attendance.status_code,
                {status.HTTP_200_OK, status.HTTP_201_CREATED},
            )

        self.assertEqual(
            last_attendance.data["records"][0]["member_status"],
            CellMemberStatus.AT_RISK,
        )
        inbox = self.client.get(self.notification_url)
        self.assertEqual(inbox.status_code, status.HTTP_200_OK)
        matching = [
            item
            for item in inbox.data["notifications"]
            if item["cell_member"]["id"] == self.member.pk
        ]
        self.assertEqual(len(matching), 1)

        marked = self.client.patch(
            reverse("notifications:detail", args=[matching[0]["id"]]),
            {"is_read": True},
            format="json",
        )
        self.assertEqual(marked.status_code, status.HTTP_200_OK)
        self.assertTrue(marked.data["is_read"])

        check_in = self.client.post(
            self.check_in_url,
            {
                "check_in_date": timezone.localdate().isoformat(),
                "notes": "Leader followed up after the attendance alert.",
            },
            format="json",
        )
        self.assertEqual(check_in.status_code, status.HTTP_201_CREATED)

        activity = self.client.get(self.activity_url)
        self.assertEqual(activity.status_code, status.HTTP_200_OK)
        self.assertEqual(activity.data["current_status"], CellMemberStatus.AT_RISK)
        self.assertEqual(len(activity.data["attendance"]), 3)
        self.assertEqual(activity.data["check_ins"][0]["id"], check_in.data["id"])
