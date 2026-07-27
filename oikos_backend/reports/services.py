from collections import defaultdict
from datetime import datetime, time, timedelta

from django.db.models import Count, Max, Q
from django.utils import timezone

from accounts.roles import UserRole
from cellgroups.models import (
    AttendanceRecord,
    CareCheckIn,
    CellGroup,
    CellMemberSource,
    CellMemberStatus,
    CellMembership,
    MemberStatusTransition,
)
from firsttimers.models import FirstTimer
from followup.models import FollowUpStage


CELL_MINISTRY_ROLES = frozenset(
    {
        UserRole.ADMIN,
        UserRole.COORDINATOR,
        UserRole.AREA_LEADER,
        UserRole.CELL_LEADER,
    }
)
FULL_FIRST_TIMER_REPORT_ROLES = frozenset(
    {
        UserRole.ADMIN,
        UserRole.COORDINATOR,
        UserRole.MEMBERSHIP_LEAD,
        UserRole.AREA_LEADER,
        UserRole.CELL_LEADER,
    }
)


def _rate(numerator, denominator):
    return {
        "numerator": numerator,
        "denominator": denominator,
        "percentage": (
            round((numerator / denominator) * 100, 1)
            if denominator
            else None
        ),
    }


def _reporting_periods(now):
    local_now = timezone.localtime(now)
    as_of = local_now.date()
    week_start = as_of - timedelta(days=as_of.weekday())
    current_month_start = as_of.replace(day=1)
    previous_month_end = current_month_start - timedelta(days=1)
    previous_month_start = previous_month_end.replace(day=1)
    return {
        "timezone": timezone.get_current_timezone_name(),
        "as_of": as_of,
        "week_start": week_start,
        "week_end": week_start + timedelta(days=6),
        "four_week_start": week_start - timedelta(weeks=3),
        "welfare_window_start": as_of - timedelta(days=13),
        "current_month_start": current_month_start,
        "previous_month_start": previous_month_start,
        "_next_month_start": (
            current_month_start.replace(year=current_month_start.year + 1, month=1)
            if current_month_start.month == 12
            else current_month_start.replace(month=current_month_start.month + 1)
        ),
        "_week_start_at": timezone.make_aware(
            datetime.combine(week_start, time.min),
            timezone.get_current_timezone(),
        ),
        "_tomorrow_at": timezone.make_aware(
            datetime.combine(as_of + timedelta(days=1), time.min),
            timezone.get_current_timezone(),
        ),
    }


def _cell_scope(user):
    queryset = CellGroup.objects.order_by("name", "id")
    if user.role in {UserRole.ADMIN, UserRole.COORDINATOR}:
        return "church", queryset
    if user.role == UserRole.AREA_LEADER:
        return "area", queryset.filter(area_leader=user)
    if user.role == UserRole.CELL_LEADER:
        return "cell_leader", queryset.filter(leader=user)
    if user.role == UserRole.MEMBERSHIP_LEAD:
        return "first_timer_ministry", queryset.none()
    return "pipeline", queryset.none()


def _first_timer_scope(user, cell_group_ids):
    queryset = FirstTimer.objects.select_related("follow_up")
    if user.role in {
        UserRole.ADMIN,
        UserRole.COORDINATOR,
        UserRole.MEMBERSHIP_LEAD,
        UserRole.CALL_CENTRE_MEMBER,
    }:
        return queryset
    return queryset.filter(
        cell_member__memberships__ended_at__isnull=True,
        cell_member__memberships__cell_group_id__in=cell_group_ids,
    ).distinct()


def _first_timer_metrics(*, user, queryset, periods, now, cell_group_ids):
    current_start = periods["current_month_start"]
    next_month_start = periods["_next_month_start"]
    previous_start = periods["previous_month_start"]
    overdue_cutoff = now - timedelta(days=7)
    aggregates = queryset.aggregate(
        all_count=Count("id"),
        all_integrated=Count(
            "id",
            filter=Q(follow_up__stage=FollowUpStage.INTEGRATED),
        ),
        current_count=Count(
            "id",
            filter=Q(
                service_date__gte=current_start,
                service_date__lt=next_month_start,
            ),
        ),
        current_integrated=Count(
            "id",
            filter=Q(
                service_date__gte=current_start,
                service_date__lt=next_month_start,
                follow_up__stage=FollowUpStage.INTEGRATED,
            ),
        ),
        previous_count=Count(
            "id",
            filter=Q(
                service_date__gte=previous_start,
                service_date__lt=current_start,
            ),
        ),
        previous_integrated=Count(
            "id",
            filter=Q(
                service_date__gte=previous_start,
                service_date__lt=current_start,
                follow_up__stage=FollowUpStage.INTEGRATED,
            ),
        ),
        overdue=Count(
            "id",
            filter=Q(
                follow_up__stage__in=(
                    FollowUpStage.NEW,
                    FollowUpStage.CONTACTED,
                ),
                follow_up__stage_changed_at__lte=overdue_cutoff,
            ),
        ),
        **{
            f"stage_{stage}": Count(
                "id",
                filter=Q(follow_up__stage=stage),
            )
            for stage in FollowUpStage.values
        },
    )
    metrics = {
        "this_month_count": aggregates["current_count"],
        "previous_month_count": aggregates["previous_count"],
        "funnel": [
            {
                "stage": stage,
                "label": FollowUpStage(stage).label,
                "count": aggregates[f"stage_{stage}"],
            }
            for stage in FollowUpStage.values
        ],
        "overdue_follow_ups": aggregates["overdue"],
    }
    if user.role not in FULL_FIRST_TIMER_REPORT_ROLES:
        return metrics

    current_conversion = _rate(
        aggregates["current_integrated"],
        aggregates["current_count"],
    )
    previous_conversion = _rate(
        aggregates["previous_integrated"],
        aggregates["previous_count"],
    )
    current_percentage = current_conversion["percentage"]
    previous_percentage = previous_conversion["percentage"]
    metrics["conversion"] = {
        "monthly": {
            "current": current_conversion,
            "previous": previous_conversion,
            "change_percentage_points": (
                round(current_percentage - previous_percentage, 1)
                if (
                    current_percentage is not None
                    and previous_percentage is not None
                )
                else None
            ),
        },
        "all_time": _rate(
            aggregates["all_integrated"],
            aggregates["all_count"],
        ),
    }

    retention_queryset = CellMembership.objects.filter(
        ended_at__isnull=True,
        member__source=CellMemberSource.FIRST_TIMER,
    )
    if user.role in {UserRole.AREA_LEADER, UserRole.CELL_LEADER}:
        retention_queryset = retention_queryset.filter(
            cell_group_id__in=cell_group_ids
        )
    retention = retention_queryset.aggregate(
        denominator=Count("id"),
        numerator=Count("id", filter=Q(retained_at__isnull=False)),
    )
    metrics["retention"] = _rate(
        retention["numerator"],
        retention["denominator"],
    )
    return metrics


def _attendance_by_cell(*, cell_group_ids, periods):
    if not cell_group_ids:
        return {}
    rows = (
        AttendanceRecord.objects.filter(
            submission__cell_group_id__in=cell_group_ids,
            submission__meeting_date__gte=periods["four_week_start"],
            submission__meeting_date__lte=periods["as_of"],
        )
        .values("submission__cell_group_id")
        .annotate(
            weekly_present=Count(
                "id",
                filter=Q(
                    present=True,
                    submission__meeting_date__gte=periods["week_start"],
                ),
            ),
            weekly_total=Count(
                "id",
                filter=Q(
                    submission__meeting_date__gte=periods["week_start"],
                ),
            ),
            four_week_present=Count(
                "id",
                filter=Q(present=True),
            ),
            four_week_total=Count("id"),
        )
    )
    return {
        row["submission__cell_group_id"]: row
        for row in rows
    }


def _status_event(transition, membership):
    return {
        "id": transition.id,
        "member_id": transition.member_id,
        "member_name": transition.member.name,
        "old_status": transition.old_status,
        "new_status": transition.new_status,
        "changed_at": transition.changed_at,
        "cell_group": {
            "id": membership.cell_group_id,
            "name": membership.cell_group.name,
        },
    }


def _cell_ministry_metrics(*, cells, periods):
    cell_group_ids = [cell.id for cell in cells]
    memberships = list(
        CellMembership.objects.filter(
            ended_at__isnull=True,
            cell_group_id__in=cell_group_ids,
        ).select_related("member", "cell_group")
    )
    membership_by_member = {
        membership.member_id: membership for membership in memberships
    }
    member_ids = list(membership_by_member)
    at_risk_memberships = [
        membership
        for membership in memberships
        if membership.member.status
        in {CellMemberStatus.AT_RISK, CellMemberStatus.CRITICAL}
    ]
    care_member_ids = [membership.member_id for membership in at_risk_memberships]

    recent_check_in_member_ids = set()
    last_check_in_by_member = {}
    if care_member_ids:
        recent_check_in_member_ids = set(
            CareCheckIn.objects.filter(
                membership__member_id__in=care_member_ids,
                deleted_at__isnull=True,
                check_in_date__gte=periods["welfare_window_start"],
                check_in_date__lte=periods["as_of"],
            ).values_list("membership__member_id", flat=True)
        )
        last_check_in_by_member = {
            row["membership__member_id"]: row["last_check_in_date"]
            for row in (
                CareCheckIn.objects.filter(
                    membership__member_id__in=care_member_ids,
                    deleted_at__isnull=True,
                    check_in_date__lte=periods["as_of"],
                )
                .values("membership__member_id")
                .annotate(last_check_in_date=Max("check_in_date"))
            )
        }

    attendance_by_cell = _attendance_by_cell(
        cell_group_ids=cell_group_ids,
        periods=periods,
    )
    member_counts = defaultdict(int)
    at_risk_counts = defaultdict(int)
    critical_counts = defaultdict(int)
    care_denominators = defaultdict(int)
    care_numerators = defaultdict(int)
    for membership in memberships:
        cell_id = membership.cell_group_id
        member_counts[cell_id] += 1
        if membership.member.status == CellMemberStatus.AT_RISK:
            at_risk_counts[cell_id] += 1
        if membership.member.status == CellMemberStatus.CRITICAL:
            critical_counts[cell_id] += 1
        if membership.member.status in {
            CellMemberStatus.AT_RISK,
            CellMemberStatus.CRITICAL,
        }:
            care_denominators[cell_id] += 1
            if membership.member_id in recent_check_in_member_ids:
                care_numerators[cell_id] += 1

    cells_payload = []
    for cell in cells:
        attendance = attendance_by_cell.get(cell.id, {})
        cells_payload.append(
            {
                "id": cell.id,
                "name": cell.name,
                "current_member_count": member_counts[cell.id],
                "weekly_attendance": _rate(
                    attendance.get("weekly_present", 0),
                    attendance.get("weekly_total", 0),
                ),
                "trailing_four_week_attendance": _rate(
                    attendance.get("four_week_present", 0),
                    attendance.get("four_week_total", 0),
                ),
                "at_risk_count": at_risk_counts[cell.id],
                "critical_count": critical_counts[cell.id],
                "welfare_check_in_completion": _rate(
                    care_numerators[cell.id],
                    care_denominators[cell.id],
                ),
            }
        )

    transitions = []
    if member_ids:
        transitions = list(
            MemberStatusTransition.objects.filter(
                member_id__in=member_ids,
                changed_at__gte=periods["_week_start_at"],
                changed_at__lt=periods["_tomorrow_at"],
            )
            .select_related("member")
            .order_by("-changed_at", "-id")
        )
    status_changes = {
        "newly_at_risk": [],
        "newly_critical": [],
        "recovered_to_active": [],
    }
    for transition in transitions:
        membership = membership_by_member[transition.member_id]
        event = _status_event(transition, membership)
        if transition.new_status == CellMemberStatus.AT_RISK:
            status_changes["newly_at_risk"].append(event)
        elif transition.new_status == CellMemberStatus.CRITICAL:
            status_changes["newly_critical"].append(event)
        elif (
            transition.new_status == CellMemberStatus.ACTIVE
            and transition.old_status
            in {CellMemberStatus.AT_RISK, CellMemberStatus.CRITICAL}
        ):
            status_changes["recovered_to_active"].append(event)

    needs_attention = []
    status_priority = {
        CellMemberStatus.CRITICAL: 0,
        CellMemberStatus.AT_RISK: 1,
    }
    for membership in at_risk_memberships:
        if membership.member_id in recent_check_in_member_ids:
            continue
        last_check_in_date = last_check_in_by_member.get(membership.member_id)
        needs_attention.append(
            {
                "member_id": membership.member_id,
                "member_name": membership.member.name,
                "status": membership.member.status,
                "cell_group": {
                    "id": membership.cell_group_id,
                    "name": membership.cell_group.name,
                },
                "last_check_in_date": last_check_in_date,
                "days_since_last_check_in": (
                    (periods["as_of"] - last_check_in_date).days
                    if last_check_in_date
                    else None
                ),
            }
        )
    needs_attention.sort(
        key=lambda item: (
            status_priority[item["status"]],
            (
                -item["days_since_last_check_in"]
                if item["days_since_last_check_in"] is not None
                else float("-inf")
            ),
            item["member_name"].casefold(),
            item["member_id"],
        )
    )

    weekly_present = sum(
        row.get("weekly_present", 0) for row in attendance_by_cell.values()
    )
    weekly_total = sum(
        row.get("weekly_total", 0) for row in attendance_by_cell.values()
    )
    four_week_present = sum(
        row.get("four_week_present", 0) for row in attendance_by_cell.values()
    )
    four_week_total = sum(
        row.get("four_week_total", 0) for row in attendance_by_cell.values()
    )
    return {
        "current_status": {
            "at_risk": sum(at_risk_counts.values()),
            "critical": sum(critical_counts.values()),
        },
        "attendance": {
            "weekly": _rate(weekly_present, weekly_total),
            "trailing_four_weeks": _rate(
                four_week_present,
                four_week_total,
            ),
        },
        "welfare_check_in_completion": _rate(
            len(recent_check_in_member_ids),
            len(at_risk_memberships),
        ),
        "status_changes": status_changes,
        "cells": cells_payload,
        "needs_attention": needs_attention,
    }


def build_report_summary(*, user, now=None):
    now = now or timezone.now()
    periods = _reporting_periods(now)
    scope_level, cell_queryset = _cell_scope(user)
    cells = list(cell_queryset)
    cell_group_ids = [cell.id for cell in cells]
    first_timer_queryset = _first_timer_scope(user, cell_group_ids)
    payload = {
        "generated_at": now,
        "periods": {
            key: value
            for key, value in periods.items()
            if not key.startswith("_")
        },
        "scope": {
            "role": user.role,
            "level": scope_level,
            "cell_group_ids": cell_group_ids,
        },
        "first_timers": _first_timer_metrics(
            user=user,
            queryset=first_timer_queryset,
            periods=periods,
            now=now,
            cell_group_ids=cell_group_ids,
        ),
    }
    if user.role in CELL_MINISTRY_ROLES:
        payload["cell_ministry"] = _cell_ministry_metrics(
            cells=cells,
            periods=periods,
        )
    return payload
