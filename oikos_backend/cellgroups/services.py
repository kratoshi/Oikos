from datetime import datetime

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.mail import EmailMultiAlternatives
from django.db import transaction
from django.db.models import Q
from django.template.loader import render_to_string
from django.utils import timezone

from accounts.roles import (
    FIRST_TIMER_ASSIGNMENT_ROLES,
    FIRST_TIMER_INTEGRATION_ROLES,
    UserRole,
)
from firsttimers.models import FirstTimer
from followup.models import FollowUpRecord, FollowUpStage

from .models import (
    AssignmentEmail,
    AssignmentEmailStatus,
    AttendanceRecord,
    AttendanceSubmission,
    CareCheckIn,
    CellGroup,
    CellMember,
    CellMembership,
    CellMemberSource,
    CellMemberStatus,
    MemberStatusTransition,
    MemberStatusTransitionSource,
    MembershipEndReason,
    Notification,
    NotificationEmail,
    NotificationEmailStatus,
    NotificationType,
)


def _normalize_text(value):
    return value.strip() if isinstance(value, str) else value


def _validate_attendance_date(meeting_date, *, now=None):
    now = now or timezone.now()
    if meeting_date > timezone.localdate(now):
        raise ValidationError(
            {"meeting_date": "Attendance cannot be submitted for a future date."}
        )


def _meeting_at(cell_group, meeting_date):
    naive_value = datetime.combine(meeting_date, cell_group.meeting_time)
    return timezone.make_aware(naive_value, timezone.get_current_timezone())


def _memberships_at_meeting(cell_group, meeting_at, *, lock=False):
    queryset = (
        CellMembership.objects.filter(
            cell_group=cell_group,
            started_at__lte=meeting_at,
        )
        .filter(Q(ended_at__isnull=True) | Q(ended_at__gt=meeting_at))
        .select_related("member", "cell_group")
        .order_by("member__name", "member_id", "id")
    )
    if lock:
        queryset = queryset.select_for_update()
    return queryset


def _validate_present_member_ids(present_member_ids, memberships):
    if len(present_member_ids) != len(set(present_member_ids)):
        raise ValidationError(
            {"present_member_ids": "Member IDs must be unique."}
        )
    roster_ids = {membership.member_id for membership in memberships}
    unknown_ids = set(present_member_ids) - roster_ids
    if unknown_ids:
        raise ValidationError(
            {
                "present_member_ids": (
                    "Every present member must belong to this Cell Group at "
                    "the meeting time."
                )
            }
        )
    return set(present_member_ids)


def _apply_member_status(
    *,
    member,
    new_status,
    source,
    attendance_submission=None,
    changed_by=None,
    changed_at=None,
):
    if new_status not in CellMemberStatus.values:
        raise ValidationError({"status": "Select a valid member status."})
    if member.status == new_status:
        return member, None

    changed_at = changed_at or timezone.now()
    old_status = member.status
    CellMember.objects.filter(pk=member.pk).update(
        status=new_status,
        status_updated_at=changed_at,
        updated_at=changed_at,
    )
    member.status = new_status
    member.status_updated_at = changed_at
    member.updated_at = changed_at
    transition = MemberStatusTransition(
        member=member,
        old_status=old_status,
        new_status=new_status,
        source=source,
        attendance_submission=attendance_submission,
        changed_by=changed_by,
        changed_at=changed_at,
    )
    transition.full_clean()
    transition.save()
    _create_status_notifications(transition)
    return member, transition


def _notification_type_for_status(status):
    return {
        CellMemberStatus.AT_RISK: NotificationType.STATUS_AT_RISK,
        CellMemberStatus.CRITICAL: NotificationType.STATUS_CRITICAL,
    }.get(status)


def _status_notification_message(*, member, cell_group, status):
    return (
        f"{member.name} in {cell_group.name} is now "
        f"{CellMemberStatus(status).label} based on submitted attendance."
    )


def _status_notification_recipients(cell_group, *, include_cell_leadership=True):
    User = get_user_model()
    recipients = {}
    if include_cell_leadership:
        recipients.update(
            {
                user.pk: user
                for user in (cell_group.leader, cell_group.area_leader)
                if user is not None and user.is_active
            }
        )
    for user in User.objects.filter(
        role__in=(UserRole.ADMIN, UserRole.COORDINATOR),
        is_active=True,
    ):
        recipients[user.pk] = user
    return recipients.values()


def _create_status_notifications(transition):
    notification_type = _notification_type_for_status(transition.new_status)
    if (
        notification_type is None
        or transition.attendance_submission_id is None
    ):
        return []

    current_membership = (
        CellMembership.objects.filter(
            member=transition.member,
            ended_at__isnull=True,
        )
        .select_related("cell_group__leader", "cell_group__area_leader")
        .first()
    )
    cell_group = (
        current_membership.cell_group
        if current_membership is not None
        else transition.attendance_submission.cell_group
    )
    notifications = []
    for recipient in _status_notification_recipients(
        cell_group,
        include_cell_leadership=current_membership is not None,
    ):
        notification, created = Notification.objects.get_or_create(
            recipient=recipient,
            status_transition=transition,
            defaults={
                "cell_member": transition.member,
                "cell_group": cell_group,
                "notification_type": notification_type,
                "message": _status_notification_message(
                    member=transition.member,
                    cell_group=cell_group,
                    status=transition.new_status,
                ),
            },
        )
        email_outbox, email_created = NotificationEmail.objects.get_or_create(
            notification=notification,
            defaults={"recipient_email": recipient.email},
        )
        notifications.append(notification)
        if created or email_created:
            transaction.on_commit(
                lambda email_id=email_outbox.pk: send_notification_email(email_id)
            )
    return notifications


@transaction.atomic
def mark_notification_read(*, notification, read_at=None):
    notification = Notification.objects.select_for_update().get(
        pk=notification.pk
    )
    if notification.is_read:
        return notification
    notification.is_read = True
    notification.read_at = read_at or timezone.now()
    notification.full_clean()
    notification.save(update_fields=("is_read", "read_at"))
    return notification


@transaction.atomic
def change_member_status_manually(
    *,
    member,
    new_status,
    changed_by,
    changed_at=None,
):
    if new_status not in {
        CellMemberStatus.ACTIVE,
        CellMemberStatus.INACTIVE,
    }:
        raise ValidationError(
            {"status": "Only Active and Inactive may be selected manually."}
        )
    member = CellMember.objects.select_for_update().get(pk=member.pk)
    return _apply_member_status(
        member=member,
        new_status=new_status,
        source=MemberStatusTransitionSource.MANUAL,
        changed_by=changed_by,
        changed_at=changed_at,
    )


@transaction.atomic
def recompute_member_status(*, member, attendance_submission):
    member_id = member.pk if isinstance(member, CellMember) else member
    member = CellMember.objects.select_for_update().get(pk=member_id)
    if member.status == CellMemberStatus.INACTIVE:
        return member, None

    latest_reactivation = (
        member.status_transitions.filter(
            source=MemberStatusTransitionSource.MANUAL,
            old_status=CellMemberStatus.INACTIVE,
            new_status=CellMemberStatus.ACTIVE,
        )
        .order_by("-changed_at", "-id")
        .first()
    )
    records = AttendanceRecord.objects.filter(membership__member=member)
    if latest_reactivation is not None:
        records = records.filter(
            submission__meeting_at__gt=latest_reactivation.changed_at
        )
    records = records.order_by(
        "-submission__meeting_at",
        "-submission_id",
        "-id",
    )

    absence_streak = 0
    for present in records.values_list("present", flat=True):
        if present:
            break
        absence_streak += 1
        if absence_streak >= 6:
            break

    if absence_streak >= 6:
        new_status = CellMemberStatus.CRITICAL
    elif absence_streak >= 3:
        new_status = CellMemberStatus.AT_RISK
    else:
        new_status = CellMemberStatus.ACTIVE

    return _apply_member_status(
        member=member,
        new_status=new_status,
        source=MemberStatusTransitionSource.ATTENDANCE,
        attendance_submission=attendance_submission,
    )


@transaction.atomic
def evaluate_first_timer_retention(*, membership, evaluated_at=None):
    membership = (
        CellMembership.objects.select_for_update()
        .select_related("member")
        .get(pk=membership.pk)
    )
    if (
        membership.retained_at is not None
        or membership.member.source != CellMemberSource.FIRST_TIMER
    ):
        return membership

    attendance_states = list(
        AttendanceRecord.objects.filter(membership=membership)
        .order_by("submission__meeting_at", "submission_id", "id")
        .values_list("present", flat=True)
    )
    qualifies = any(
        sum(attendance_states[index : index + 4]) >= 2
        for index in range(max(0, len(attendance_states) - 3))
    )
    if qualifies:
        membership.retained_at = evaluated_at or timezone.now()
        membership.save(update_fields=("retained_at",))
    return membership


@transaction.atomic
def create_care_check_in(
    *,
    member,
    checked_in_by,
    check_in_date,
    notes,
):
    member = CellMember.objects.select_for_update().get(pk=member.pk)
    membership = (
        CellMembership.objects.select_for_update()
        .filter(member=member, ended_at__isnull=True)
        .select_related("cell_group")
        .first()
    )
    if membership is None:
        raise ValidationError(
            {"detail": "This member has no current Cell Membership."}
        )
    check_in = CareCheckIn(
        membership=membership,
        checked_in_by=checked_in_by,
        check_in_date=check_in_date,
        notes=_normalize_text(notes),
        member_status_at_time=member.status,
    )
    check_in.full_clean()
    check_in.save()
    return check_in


@transaction.atomic
def update_care_check_in(
    *,
    check_in,
    check_in_date=None,
    notes=None,
):
    check_in = (
        CareCheckIn.objects.select_for_update()
        .select_related("membership__member", "membership__cell_group")
        .get(pk=check_in.pk)
    )
    if check_in.deleted_at is not None:
        raise ValidationError({"detail": "This care check-in has been deleted."})
    if check_in_date is not None:
        check_in.check_in_date = check_in_date
    if notes is not None:
        check_in.notes = _normalize_text(notes)
    check_in.full_clean()
    check_in.save(update_fields=("check_in_date", "notes", "updated_at"))
    return check_in


@transaction.atomic
def soft_delete_care_check_in(*, check_in, deleted_by, deleted_at=None):
    check_in = CareCheckIn.objects.select_for_update().get(pk=check_in.pk)
    if check_in.deleted_at is not None:
        return check_in
    check_in.deleted_at = deleted_at or timezone.now()
    check_in.deleted_by = deleted_by
    check_in.full_clean()
    check_in.save(update_fields=("deleted_at", "deleted_by", "updated_at"))
    return check_in


def _transition_effective_at(transition):
    if transition.attendance_submission_id is not None:
        return transition.attendance_submission.meeting_at
    return transition.changed_at


def first_timer_cell_activity(*, first_timer, user):
    member = (
        CellMember.objects.filter(first_timer=first_timer)
        .select_related("first_timer")
        .first()
    )
    if member is None:
        raise ValidationError(
            {"detail": "This first-timer has no linked Cell Member."}
        )
    current_membership = (
        CellMembership.objects.filter(member=member, ended_at__isnull=True)
        .select_related("cell_group__leader", "cell_group__area_leader")
        .first()
    )
    is_membership_lead = user.role == UserRole.MEMBERSHIP_LEAD
    attendance_queryset = (
        AttendanceRecord.objects.filter(membership__member=member)
        .select_related(
            "submission__cell_group__leader",
            "submission__cell_group__area_leader",
            "membership__cell_group",
        )
        .order_by("submission__meeting_at", "submission_id", "id")
    )
    transitions = list(
        MemberStatusTransition.objects.filter(member=member)
        .select_related(
            "attendance_submission__cell_group__leader",
            "attendance_submission__cell_group__area_leader",
            "changed_by",
        )
        .order_by("changed_at", "id")
    )
    check_ins = (
        CareCheckIn.objects.filter(
            membership__member=member,
            deleted_at__isnull=True,
        )
        .select_related(
            "membership__cell_group__leader",
            "membership__cell_group__area_leader",
            "checked_in_by",
        )
        .order_by("check_in_date", "created_at", "id")
    )

    if not is_membership_lead:
        return {
            "first_timer": first_timer,
            "member": member,
            "current_membership": current_membership,
            "current_status": member.status,
            "is_retained": bool(
                current_membership and current_membership.is_retained
            ),
            "retained_at": (
                current_membership.retained_at
                if current_membership
                else None
            ),
            "limited_to_first_four_meetings": False,
            "window_closed": False,
            "attendance_records": list(attendance_queryset),
            "status_transitions": transitions,
            "care_check_ins": list(check_ins),
        }

    if current_membership is None:
        return {
            "first_timer": first_timer,
            "member": member,
            "current_membership": None,
            "current_status": None,
            "is_retained": False,
            "retained_at": None,
            "limited_to_first_four_meetings": True,
            "window_closed": False,
            "attendance_records": [],
            "status_transitions": [],
            "care_check_ins": [],
        }

    visible_attendance = list(
        attendance_queryset.filter(membership=current_membership)[:4]
    )
    window_closed = len(visible_attendance) == 4
    cutoff_at = (
        visible_attendance[-1].submission.meeting_at
        if window_closed
        else timezone.now()
    )
    visibility_cutoff_at = (
        visible_attendance[-1].submission.first_submitted_at
        if window_closed
        else timezone.now()
    )
    visible_submission_ids = {
        record.submission_id for record in visible_attendance
    }
    visible_transitions = [
        transition
        for transition in transitions
        if (
            (
                transition.attendance_submission_id
                in visible_submission_ids
            )
            or (
                transition.attendance_submission_id is None
                and current_membership.started_at
                <= transition.changed_at
                <= visibility_cutoff_at
            )
        )
    ]
    assignment_start_date = timezone.localtime(
        current_membership.started_at
    ).date()
    cutoff_date = timezone.localtime(cutoff_at).date()
    visible_check_ins = list(
        check_ins.filter(
            membership=current_membership,
            check_in_date__gte=assignment_start_date,
            check_in_date__lte=cutoff_date,
            created_at__lte=visibility_cutoff_at,
            updated_at__lte=visibility_cutoff_at,
        )
    )

    status_as_of_cutoff = CellMemberStatus.ACTIVE
    if transitions:
        ordered_by_effective_time = sorted(
            transitions,
            key=lambda transition: (
                _transition_effective_at(transition),
                transition.pk,
            ),
        )
        status_as_of_cutoff = ordered_by_effective_time[0].old_status
        for transition in ordered_by_effective_time:
            if _transition_effective_at(transition) <= cutoff_at:
                status_as_of_cutoff = transition.new_status

    return {
        "first_timer": first_timer,
        "member": member,
        "current_membership": current_membership,
        "current_status": status_as_of_cutoff,
        "is_retained": current_membership.is_retained,
        "retained_at": current_membership.retained_at,
        "limited_to_first_four_meetings": True,
        "window_closed": window_closed,
        "attendance_records": visible_attendance,
        "status_transitions": visible_transitions,
        "care_check_ins": visible_check_ins,
    }


def cell_member_activity(*, member):
    member = CellMember.objects.select_related("first_timer").get(pk=member.pk)
    current_membership = (
        CellMembership.objects.filter(member=member, ended_at__isnull=True)
        .select_related("cell_group__leader", "cell_group__area_leader")
        .first()
    )
    attendance_records = list(
        AttendanceRecord.objects.filter(membership__member=member)
        .select_related(
            "submission__cell_group__leader",
            "submission__cell_group__area_leader",
            "membership__cell_group",
        )
        .order_by("submission__meeting_at", "submission_id", "id")
    )
    status_transitions = list(
        MemberStatusTransition.objects.filter(member=member)
        .select_related(
            "attendance_submission__cell_group__leader",
            "attendance_submission__cell_group__area_leader",
            "changed_by",
        )
        .order_by("changed_at", "id")
    )
    care_check_ins = list(
        CareCheckIn.objects.filter(
            membership__member=member,
            deleted_at__isnull=True,
        )
        .select_related(
            "membership__cell_group__leader",
            "membership__cell_group__area_leader",
            "checked_in_by",
        )
        .order_by("check_in_date", "created_at", "id")
    )
    return {
        "member": member,
        "current_membership": current_membership,
        "current_status": member.status,
        "is_retained": bool(
            current_membership and current_membership.is_retained
        ),
        "retained_at": (
            current_membership.retained_at
            if current_membership
            else None
        ),
        "attendance_records": attendance_records,
        "status_transitions": status_transitions,
        "care_check_ins": care_check_ins,
    }


def attendance_snapshot(*, cell_group, meeting_date, now=None):
    now = now or timezone.now()
    _validate_attendance_date(meeting_date, now=now)
    submission = (
        AttendanceSubmission.objects.filter(
            cell_group=cell_group,
            meeting_date=meeting_date,
        )
        .select_related("cell_group", "submitted_by", "last_updated_by")
        .first()
    )
    if submission is None:
        meeting_at = _meeting_at(cell_group, meeting_date)
        memberships = list(_memberships_at_meeting(cell_group, meeting_at))
        return {
            "id": None,
            "cell_group_id": cell_group.pk,
            "meeting_date": meeting_date,
            "submitted": False,
            "first_submitted_at": None,
            "updated_at": None,
            "editable_until": None,
            "is_editable": True,
            "records": [
                {
                    "membership_id": membership.pk,
                    "member_id": membership.member_id,
                    "member_name": membership.member.name,
                    "member_status": membership.member.status,
                    "member_source": membership.member.source,
                    "present": None,
                }
                for membership in memberships
            ],
        }

    records = (
        submission.records.select_related("membership__member")
        .order_by("membership__member__name", "membership__member_id", "id")
    )
    return {
        "id": submission.pk,
        "cell_group_id": submission.cell_group_id,
        "meeting_date": submission.meeting_date,
        "submitted": True,
        "first_submitted_at": submission.first_submitted_at,
        "updated_at": submission.updated_at,
        "editable_until": submission.correction_deadline,
        "is_editable": now <= submission.correction_deadline,
        "records": [
            {
                "membership_id": record.membership_id,
                "member_id": record.membership.member_id,
                "member_name": record.membership.member.name,
                "member_status": record.membership.member.status,
                "member_source": record.membership.member.source,
                "present": record.present,
            }
            for record in records
        ],
    }


@transaction.atomic
def submit_cell_attendance(
    *,
    cell_group,
    meeting_date,
    present_member_ids,
    submitted_by,
    now=None,
):
    now = now or timezone.now()
    _validate_attendance_date(meeting_date, now=now)
    cell_group = CellGroup.objects.select_for_update().get(pk=cell_group.pk)
    submission = (
        AttendanceSubmission.objects.select_for_update()
        .filter(cell_group=cell_group, meeting_date=meeting_date)
        .first()
    )
    created = submission is None

    if submission is None:
        meeting_at = _meeting_at(cell_group, meeting_date)
        memberships = list(
            _memberships_at_meeting(cell_group, meeting_at, lock=True)
        )
        present_ids = _validate_present_member_ids(
            present_member_ids,
            memberships,
        )
        submission = AttendanceSubmission(
            cell_group=cell_group,
            meeting_date=meeting_date,
            meeting_at=meeting_at,
            submitted_by=submitted_by,
            last_updated_by=submitted_by,
        )
        submission.full_clean()
        submission.save()
        for membership in memberships:
            record = AttendanceRecord(
                submission=submission,
                membership=membership,
                present=membership.member_id in present_ids,
                recorded_by=submitted_by,
            )
            record.full_clean()
            record.save()
    else:
        if now > submission.correction_deadline:
            raise ValidationError(
                {
                    "meeting_date": (
                        "Attendance can no longer be corrected because the "
                        "seven-day correction window has closed."
                    )
                }
            )
        records = list(
            submission.records.select_for_update().select_related(
                "membership__member"
            )
        )
        memberships = [record.membership for record in records]
        present_ids = _validate_present_member_ids(
            present_member_ids,
            memberships,
        )
        for record in records:
            record.present = record.membership.member_id in present_ids
            record.recorded_by = submitted_by
            record.full_clean()
            record.save(update_fields=("present", "recorded_by", "updated_at"))
        submission.last_updated_by = submitted_by
        submission.save(update_fields=("last_updated_by", "updated_at"))

    member_ids = {
        membership.member_id
        for membership in memberships
    }
    for member_id in sorted(member_ids):
        recompute_member_status(
            member=member_id,
            attendance_submission=submission,
        )
    for membership in sorted(memberships, key=lambda item: item.pk):
        evaluate_first_timer_retention(membership=membership)

    return attendance_snapshot(
        cell_group=cell_group,
        meeting_date=meeting_date,
        now=now,
    ), created


@transaction.atomic
def create_cell_group(
    *,
    name,
    leader,
    meeting_day,
    meeting_time,
    location,
    area_leader=None,
    capacity=None,
):
    cell_group = CellGroup(
        name=_normalize_text(name),
        leader=leader,
        area_leader=area_leader,
        meeting_day=meeting_day,
        meeting_time=meeting_time,
        location=_normalize_text(location),
        capacity=capacity,
    )
    cell_group.full_clean()
    cell_group.save()
    return cell_group


def _validate_active_leader(user, *, field_name, expected_roles):
    if not user.is_active or user.role not in expected_roles:
        role_names = " or ".join(
            UserRole(role).label for role in expected_roles
        )
        raise ValidationError(
            {
                field_name: (
                    f"The selected user must be an active {role_names}."
                )
            }
        )


@transaction.atomic
def assign_cell_group_leader(*, cell_group, leader):
    cell_group = CellGroup.objects.select_for_update().get(pk=cell_group.pk)
    _validate_active_leader(
        leader,
        field_name="leader_id",
        expected_roles=(UserRole.CELL_LEADER, UserRole.AREA_LEADER),
    )
    cell_group.leader = leader
    cell_group.full_clean()
    cell_group.save(update_fields=("leader", "updated_at"))
    return cell_group


@transaction.atomic
def assign_cell_group_area_leader(*, cell_group, area_leader):
    cell_group = CellGroup.objects.select_for_update().get(pk=cell_group.pk)
    _validate_active_leader(
        area_leader,
        field_name="area_leader_id",
        expected_roles=(UserRole.AREA_LEADER,),
    )
    cell_group.area_leader = area_leader
    cell_group.full_clean()
    cell_group.save(update_fields=("area_leader", "updated_at"))
    return cell_group


def _create_member_with_membership(*, cell_group, member):
    member.full_clean()
    member.save()
    membership = CellMembership(member=member, cell_group=cell_group)
    membership.full_clean()
    membership.save()
    return member


@transaction.atomic
def create_existing_cell_member(
    *,
    cell_group,
    name,
    phone="",
    joined_date=None,
):
    values = {
        "name": _normalize_text(name),
        "phone": _normalize_text(phone),
        "source": CellMemberSource.EXISTING_MEMBER,
    }
    if joined_date is not None:
        values["joined_date"] = joined_date
    return _create_member_with_membership(
        cell_group=cell_group,
        member=CellMember(**values),
    )


@transaction.atomic
def create_first_timer_cell_member(
    *,
    cell_group,
    first_timer,
    joined_date=None,
):
    member = CellMember(
        name=first_timer.name,
        phone=first_timer.phone,
        source=CellMemberSource.FIRST_TIMER,
        first_timer=first_timer,
        joined_date=joined_date or timezone.localdate(),
    )
    return _create_member_with_membership(
        cell_group=cell_group,
        member=member,
    )


def first_timer_has_active_cell_membership(first_timer):
    try:
        member = first_timer.cell_member
    except CellMember.DoesNotExist:
        return False
    return (
        member.status == CellMemberStatus.ACTIVE
        and member.memberships.filter(ended_at__isnull=True).exists()
    )


def capacity_warning_for(cell_group):
    if cell_group.capacity is None:
        return None
    current_count = cell_group.memberships.filter(ended_at__isnull=True).count()
    if current_count < cell_group.capacity:
        return None
    if current_count == cell_group.capacity:
        return (
            f"{cell_group.name} has reached its capacity of "
            f"{cell_group.capacity}."
        )
    return (
        f"{cell_group.name} is over its capacity of {cell_group.capacity} "
        f"with {current_count} current members."
    )


@transaction.atomic
def send_notification_email(notification_email_id):
    notification_email = (
        NotificationEmail.objects.select_for_update()
        .select_related(
            "notification__recipient",
            "notification__cell_member",
            "notification__cell_group",
            "notification__status_transition",
        )
        .get(pk=notification_email_id)
    )
    if notification_email.status == NotificationEmailStatus.SENT:
        return notification_email

    notification = notification_email.notification
    attempted_at = timezone.now()
    notification_email.attempt_count += 1
    notification_email.last_attempted_at = attempted_at
    try:
        context = {
            "recipient": notification.recipient,
            "notification": notification,
            "member": notification.cell_member,
            "cell_group": notification.cell_group,
        }
        message = EmailMultiAlternatives(
            subject=(
                f"{notification.cell_member.name} is now "
                f"{notification.status_transition.get_new_status_display()}"
            ),
            body=render_to_string(
                "cellgroups/email/status_notification.txt",
                context,
            ),
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[notification_email.recipient_email],
        )
        message.attach_alternative(
            render_to_string(
                "cellgroups/email/status_notification.html",
                context,
            ),
            "text/html",
        )
        sent_count = message.send(fail_silently=False)
        if sent_count != 1:
            raise RuntimeError("The email backend did not confirm delivery.")
    except Exception as error:
        notification_email.status = NotificationEmailStatus.FAILED
        notification_email.last_error = str(error)[:2000]
        notification_email.full_clean()
        notification_email.save(
            update_fields=(
                "attempt_count",
                "last_attempted_at",
                "status",
                "last_error",
                "updated_at",
            )
        )
        return notification_email

    notification_email.status = NotificationEmailStatus.SENT
    notification_email.last_error = ""
    notification_email.sent_at = attempted_at
    notification_email.full_clean()
    notification_email.save(
        update_fields=(
            "attempt_count",
            "last_attempted_at",
            "status",
            "last_error",
            "sent_at",
            "updated_at",
        )
    )
    return notification_email


def send_assignment_email(assignment_email_id):
    assignment_email = AssignmentEmail.objects.select_related(
        "recipient",
        "membership__member__first_timer",
        "membership__cell_group",
    ).get(pk=assignment_email_id)
    if assignment_email.status == AssignmentEmailStatus.SENT:
        return assignment_email

    membership = assignment_email.membership
    context = {
        "recipient": assignment_email.recipient,
        "member": membership.member,
        "first_timer": membership.member.first_timer,
        "cell_group": membership.cell_group,
    }
    message = EmailMultiAlternatives(
        subject=f"First-timer assigned to {membership.cell_group.name}",
        body=render_to_string("cellgroups/email/assignment.txt", context),
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[assignment_email.recipient_email],
    )
    message.attach_alternative(
        render_to_string("cellgroups/email/assignment.html", context),
        "text/html",
    )

    attempted_at = timezone.now()
    assignment_email.attempt_count += 1
    assignment_email.last_attempted_at = attempted_at
    try:
        sent_count = message.send(fail_silently=False)
        if sent_count != 1:
            raise RuntimeError("The email backend did not confirm delivery.")
    except Exception as error:
        assignment_email.status = AssignmentEmailStatus.FAILED
        assignment_email.last_error = str(error)[:2000]
        assignment_email.save(
            update_fields=(
                "attempt_count",
                "last_attempted_at",
                "status",
                "last_error",
            )
        )
        return assignment_email

    assignment_email.status = AssignmentEmailStatus.SENT
    assignment_email.last_error = ""
    assignment_email.sent_at = attempted_at
    assignment_email.save(
        update_fields=(
            "attempt_count",
            "last_attempted_at",
            "status",
            "last_error",
            "sent_at",
        )
    )
    return assignment_email


def _create_assignment_emails(membership):
    cell_group = membership.cell_group
    recipients = {
        user.pk: user
        for user in (cell_group.leader, cell_group.area_leader)
        if user is not None
    }
    assignment_emails = []
    for recipient in recipients.values():
        assignment_email, _ = AssignmentEmail.objects.get_or_create(
            membership=membership,
            recipient=recipient,
            defaults={"recipient_email": recipient.email},
        )
        assignment_emails.append(assignment_email)

    for assignment_email in assignment_emails:
        transaction.on_commit(
            lambda email_id=assignment_email.pk: send_assignment_email(email_id)
        )
    return assignment_emails


def _lock_first_timer_and_follow_up(first_timer):
    locked_first_timer = FirstTimer.objects.select_for_update().get(
        pk=first_timer.pk
    )
    locked_follow_up = FollowUpRecord.objects.select_for_update().get(
        first_timer_id=locked_first_timer.pk
    )
    return locked_first_timer, locked_follow_up


def _move_follow_up_to_assigned(follow_up):
    if follow_up.stage != FollowUpStage.ASSIGNED:
        follow_up.stage = FollowUpStage.ASSIGNED
        follow_up.save(update_fields=("stage", "stage_changed_at", "updated_at"))


@transaction.atomic
def assign_first_timer_to_cell(*, first_timer, cell_group, assigned_by):
    if assigned_by.role not in FIRST_TIMER_ASSIGNMENT_ROLES:
        raise ValidationError(
            {"detail": "Your Oikos role cannot assign first-timers."}
        )

    first_timer, follow_up = _lock_first_timer_and_follow_up(first_timer)
    cell_group = CellGroup.objects.select_for_update().get(pk=cell_group.pk)

    if follow_up.stage == FollowUpStage.INTEGRATED:
        raise ValidationError(
            {
                "first_timer_reference": (
                    "An Integrated member cannot be reassigned through the "
                    "first-timer pipeline."
                )
            }
        )

    member = (
        CellMember.objects.select_for_update()
        .filter(first_timer=first_timer)
        .first()
    )
    current_membership = None
    if member is not None:
        current_membership = (
            CellMembership.objects.select_for_update()
            .filter(member=member, ended_at__isnull=True)
            .first()
        )

    if (
        current_membership is not None
        and current_membership.cell_group_id == cell_group.pk
    ):
        _move_follow_up_to_assigned(follow_up)
        return {
            "member": member,
            "assigned": False,
            "reassigned": False,
            "retention_restarted": False,
            "capacity_warning": capacity_warning_for(cell_group),
        }

    reassigned = current_membership is not None
    if current_membership is not None:
        current_membership.ended_at = timezone.now()
        current_membership.ended_reason = MembershipEndReason.TRANSFERRED
        current_membership.ended_by = assigned_by
        current_membership.full_clean()
        current_membership.save(
            update_fields=("ended_at", "ended_reason", "ended_by")
        )

    if member is None:
        member = CellMember(
            name=first_timer.name,
            phone=first_timer.phone,
            source=CellMemberSource.FIRST_TIMER,
            first_timer=first_timer,
        )
        member.full_clean()
        member.save()

    membership = CellMembership(member=member, cell_group=cell_group)
    membership.full_clean()
    membership.save()
    _move_follow_up_to_assigned(follow_up)
    _create_assignment_emails(membership)

    return {
        "member": member,
        "assigned": True,
        "reassigned": reassigned,
        "retention_restarted": True,
        "capacity_warning": capacity_warning_for(cell_group),
    }


@transaction.atomic
def integrate_first_timer(*, first_timer, integrated_by):
    if integrated_by.role not in FIRST_TIMER_INTEGRATION_ROLES:
        raise ValidationError(
            {"detail": "Your Oikos role cannot mark a first-timer Integrated."}
        )

    first_timer, follow_up = _lock_first_timer_and_follow_up(first_timer)
    if follow_up.stage == FollowUpStage.INTEGRATED:
        return first_timer
    if not first_timer_has_active_cell_membership(first_timer):
        raise ValidationError(
            {
                "detail": (
                    "A linked active member with a current Cell Membership is "
                    "required before Integration."
                )
            }
        )

    follow_up.stage = FollowUpStage.INTEGRATED
    follow_up.save(update_fields=("stage", "stage_changed_at", "updated_at"))
    return first_timer


@transaction.atomic
def transfer_members_to_cell(*, members, target_cell, transferred_by):
    member_ids = [member.pk for member in members]
    locked_members = list(
        CellMember.objects.select_for_update()
        .filter(pk__in=member_ids)
        .order_by("pk")
    )
    if len(locked_members) != len(member_ids):
        raise ValidationError({"member_ids": "One or more members do not exist."})

    target_cell = CellGroup.objects.select_for_update().get(pk=target_cell.pk)
    current_memberships = {
        membership.member_id: membership
        for membership in CellMembership.objects.select_for_update()
        .filter(member_id__in=member_ids, ended_at__isnull=True)
        .select_related("cell_group")
    }
    if len(current_memberships) != len(member_ids):
        raise ValidationError(
            {"member_ids": "Every selected member must have a current membership."}
        )

    is_global_manager = transferred_by.role in {
        UserRole.ADMIN,
        UserRole.COORDINATOR,
    }
    if not is_global_manager:
        if (
            transferred_by.role != UserRole.AREA_LEADER
            or target_cell.area_leader_id != transferred_by.pk
        ):
            raise ValidationError(
                {
                    "detail": (
                        "Area Leaders may transfer members only between cells "
                        "they supervise."
                    )
                }
            )

    for membership in current_memberships.values():
        if membership.cell_group_id == target_cell.pk:
            raise ValidationError(
                {
                    "member_ids": (
                        "Selected members must belong to a different source cell."
                    )
                }
            )
        if (
            not is_global_manager
            and membership.cell_group.area_leader_id != transferred_by.pk
        ):
            raise ValidationError(
                {
                    "detail": (
                        "Area Leaders may transfer members only between cells "
                        "they supervise."
                    )
                }
            )

    first_timer_ids = [
        member.first_timer_id
        for member in locked_members
        if member.first_timer_id is not None
    ]
    locked_first_timers = {
        first_timer.pk: first_timer
        for first_timer in FirstTimer.objects.select_for_update().filter(
            pk__in=first_timer_ids
        )
    }
    locked_follow_ups = {
        follow_up.first_timer_id: follow_up
        for follow_up in FollowUpRecord.objects.select_for_update().filter(
            first_timer_id__in=first_timer_ids
        )
    }

    transferred_at = timezone.now()
    retention_restarted_references = []
    for member in locked_members:
        previous = current_memberships[member.pk]
        previous.ended_at = transferred_at
        previous.ended_reason = MembershipEndReason.TRANSFERRED
        previous.ended_by = transferred_by
        previous.full_clean()
        previous.save(update_fields=("ended_at", "ended_reason", "ended_by"))

        membership = CellMembership(
            member=member,
            cell_group=target_cell,
            started_at=transferred_at,
        )
        membership.full_clean()
        membership.save()

        first_timer = locked_first_timers.get(member.first_timer_id)
        follow_up = locked_follow_ups.get(member.first_timer_id)
        if (
            member.source == CellMemberSource.FIRST_TIMER
            and first_timer is not None
            and follow_up is not None
            and follow_up.stage != FollowUpStage.INTEGRATED
        ):
            _move_follow_up_to_assigned(follow_up)
            _create_assignment_emails(membership)
            retention_restarted_references.append(first_timer.reference)

    return {
        "members": locked_members,
        "transferred_count": len(locked_members),
        "retention_restarted_references": retention_restarted_references,
        "capacity_warning": capacity_warning_for(target_cell),
    }
