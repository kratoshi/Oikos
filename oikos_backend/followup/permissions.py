from rest_framework.permissions import BasePermission

from firsttimers.access import can_access_assigned_first_timer


class CanWriteFollowUpNote(BasePermission):
    """
    Management roles can write now. Phase 3 extends object permission to the
    assigned Cell Leader and supervising Area Leader through CellMember.
    """

    message = "You do not have permission to add notes to this follow-up."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_active)

    def has_object_permission(self, request, view, follow_up):
        return can_access_assigned_first_timer(
            request.user,
            follow_up.first_timer,
        )
