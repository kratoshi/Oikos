from django.core.exceptions import ObjectDoesNotExist

from accounts.roles import FIRST_TIMER_PIPELINE_ROLES, UserRole
from followup.models import FollowUpStage


FIRST_TIMER_MANAGEMENT_ROLES = frozenset(FIRST_TIMER_PIPELINE_ROLES)


def can_manage_first_timers(user):
    return bool(
        user
        and user.is_authenticated
        and user.is_active
        and user.role in FIRST_TIMER_MANAGEMENT_ROLES
    )


def first_timers_visible_to(queryset, user):
    if can_manage_first_timers(user):
        return queryset

    if user and user.is_authenticated and user.is_active:
        if user.role == UserRole.CELL_LEADER:
            return (
                queryset.filter(
                    cell_member__memberships__ended_at__isnull=True,
                    cell_member__memberships__cell_group__leader=user,
                )
                .exclude(follow_up__stage=FollowUpStage.INTEGRATED)
                .distinct()
            )
        if user.role == UserRole.AREA_LEADER:
            return (
                queryset.filter(
                    cell_member__memberships__ended_at__isnull=True,
                    cell_member__memberships__cell_group__area_leader=user,
                )
                .exclude(follow_up__stage=FollowUpStage.INTEGRATED)
                .distinct()
            )
    return queryset.none()


def can_access_assigned_first_timer(user, first_timer):
    if can_manage_first_timers(user):
        return True
    if (
        not user
        or not user.is_authenticated
        or not user.is_active
        or first_timer.follow_up.stage == FollowUpStage.INTEGRATED
    ):
        return False

    try:
        member = first_timer.cell_member
    except ObjectDoesNotExist:
        return False
    memberships = member.memberships.filter(ended_at__isnull=True)
    if user.role == UserRole.CELL_LEADER:
        return memberships.filter(cell_group__leader=user).exists()
    if user.role == UserRole.AREA_LEADER:
        return memberships.filter(cell_group__area_leader=user).exists()
    return False
