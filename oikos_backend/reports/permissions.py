from rest_framework.permissions import BasePermission

from accounts.roles import UserRole


REPORT_SUMMARY_ROLES = frozenset(UserRole.values)


class CanViewReportSummary(BasePermission):
    message = "Your Oikos role does not allow access to dashboard metrics."

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role in REPORT_SUMMARY_ROLES
        )
