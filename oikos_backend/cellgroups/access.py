from django.core.exceptions import ObjectDoesNotExist

from accounts.roles import UserRole


CELL_MINISTRY_ADMIN_ROLES = frozenset(
    {UserRole.ADMIN, UserRole.COORDINATOR}
)


def is_cell_ministry_admin(user):
    return bool(
        user
        and user.is_authenticated
        and user.is_active
        and user.role in CELL_MINISTRY_ADMIN_ROLES
    )


def cell_groups_visible_to(queryset, user):
    if is_cell_ministry_admin(user) or user.role in {
        UserRole.MEMBERSHIP_LEAD,
        UserRole.CALL_CENTRE_MEMBER,
    }:
        return queryset
    if user.role == UserRole.AREA_LEADER:
        return queryset.filter(area_leader=user)
    if user.role == UserRole.CELL_LEADER:
        return queryset.filter(leader=user)
    return queryset.none()


def can_create_cell_group(user):
    return bool(
        user
        and user.is_authenticated
        and user.is_active
        and user.role
        in {
            UserRole.ADMIN,
            UserRole.COORDINATOR,
            UserRole.AREA_LEADER,
        }
    )


def can_view_roster(user, cell_group):
    if is_cell_ministry_admin(user):
        return True
    if user.role == UserRole.AREA_LEADER:
        return cell_group.area_leader_id == user.id
    if user.role == UserRole.CELL_LEADER:
        return cell_group.leader_id == user.id
    return False


def can_manage_roster(user, cell_group):
    return (
        is_cell_ministry_admin(user)
        or cell_group.leader_id == user.id
        or (
            user.role == UserRole.AREA_LEADER
            and cell_group.area_leader_id == user.id
        )
    )


def can_manage_attendance(user, cell_group):
    if is_cell_ministry_admin(user):
        return True
    if not user or not user.is_authenticated or not user.is_active:
        return False
    if user.role == UserRole.CELL_LEADER:
        return cell_group.leader_id == user.id
    if user.role == UserRole.AREA_LEADER:
        return cell_group.area_leader_id == user.id
    return False


def can_view_first_timer_cell_activity(user, first_timer):
    if not user or not user.is_authenticated or not user.is_active:
        return False
    try:
        member = first_timer.cell_member
    except ObjectDoesNotExist:
        return False

    if user.role in {
        UserRole.ADMIN,
        UserRole.COORDINATOR,
        UserRole.MEMBERSHIP_LEAD,
    }:
        return True

    current_membership = (
        member.memberships.filter(ended_at__isnull=True)
        .select_related("cell_group")
        .first()
    )
    if current_membership is None:
        return False
    if user.role == UserRole.CELL_LEADER:
        return current_membership.cell_group.leader_id == user.id
    if user.role == UserRole.AREA_LEADER:
        return current_membership.cell_group.area_leader_id == user.id
    return False


def can_access_member_care(user, member):
    if is_cell_ministry_admin(user):
        return True
    if not user or not user.is_authenticated or not user.is_active:
        return False
    current_membership = (
        member.memberships.filter(ended_at__isnull=True)
        .select_related("cell_group")
        .first()
    )
    if current_membership is None:
        return False
    if user.role == UserRole.CELL_LEADER:
        return current_membership.cell_group.leader_id == user.id
    if user.role == UserRole.AREA_LEADER:
        return current_membership.cell_group.area_leader_id == user.id
    return False


def can_edit_care_check_in(user, check_in):
    return bool(
        user
        and user.is_authenticated
        and user.is_active
        and check_in.deleted_at is None
        and check_in.checked_in_by_id == user.id
        and can_access_member_care(user, check_in.membership.member)
    )


def can_delete_care_check_in(user):
    return bool(
        user
        and user.is_authenticated
        and user.is_active
        and user.role == UserRole.ADMIN
    )


def can_bulk_transfer(user, target_cell):
    if is_cell_ministry_admin(user):
        return True
    return (
        user.role == UserRole.AREA_LEADER
        and target_cell.area_leader_id == user.id
    )


def can_assign_cell_leader(user, cell_group):
    if is_cell_ministry_admin(user):
        return True
    return (
        user
        and user.is_authenticated
        and user.is_active
        and user.role == UserRole.AREA_LEADER
        and cell_group.area_leader_id == user.id
    )


def can_assign_area_leader(user):
    return is_cell_ministry_admin(user)
