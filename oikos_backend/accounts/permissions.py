from rest_framework.permissions import BasePermission

from .roles import (
    FIRST_TIMER_INTEGRATION_ROLES,
    FIRST_TIMER_PIPELINE_ROLES,
    UserRole,
)


class HasOikosRole(BasePermission):
    allowed_roles: frozenset[str] = frozenset()
    message = "Your Oikos role does not allow this action."

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role in self.allowed_roles
        )


class IsAdmin(HasOikosRole):
    allowed_roles = frozenset({UserRole.ADMIN})


class IsCoordinatorOrAdmin(HasOikosRole):
    allowed_roles = frozenset({UserRole.ADMIN, UserRole.COORDINATOR})


class IsMembershipLeadOrAbove(HasOikosRole):
    allowed_roles = frozenset(
        {UserRole.ADMIN, UserRole.COORDINATOR, UserRole.MEMBERSHIP_LEAD}
    )


class CanManageInvitations(HasOikosRole):
    allowed_roles = frozenset(
        {UserRole.ADMIN, UserRole.COORDINATOR, UserRole.MEMBERSHIP_LEAD}
    )


class CanManageFirstTimerPipeline(HasOikosRole):
    allowed_roles = frozenset(FIRST_TIMER_PIPELINE_ROLES)


class CanIntegrateFirstTimer(HasOikosRole):
    allowed_roles = frozenset(FIRST_TIMER_INTEGRATION_ROLES)
