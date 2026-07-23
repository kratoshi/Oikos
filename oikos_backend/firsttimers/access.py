from accounts.roles import UserRole


FIRST_TIMER_MANAGEMENT_ROLES = frozenset(
    {
        UserRole.ADMIN,
        UserRole.COORDINATOR,
        UserRole.MEMBERSHIP_LEAD,
    }
)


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

    # Phase 3 will scope Cell and Area Leaders through the assigned CellMember.
    return queryset.none()
