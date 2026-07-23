from accounts.roles import FIRST_TIMER_PIPELINE_ROLES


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

    # Phase 3 will scope Cell and Area Leaders through the assigned CellMember.
    return queryset.none()
