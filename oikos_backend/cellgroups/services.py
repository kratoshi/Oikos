from django.db import transaction
from django.utils import timezone

from .models import (
    CellGroup,
    CellMember,
    CellMembership,
    CellMemberSource,
    CellMemberStatus,
)


def _normalize_text(value):
    return value.strip() if isinstance(value, str) else value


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
