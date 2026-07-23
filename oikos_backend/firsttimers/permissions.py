from rest_framework.permissions import BasePermission

from .access import FIRST_TIMER_MANAGEMENT_ROLES


class CanSubmitFirstTimer(BasePermission):
    message = "Your Oikos role does not allow authenticated first-timer intake."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return True
        return user.is_active and user.role in FIRST_TIMER_MANAGEMENT_ROLES
