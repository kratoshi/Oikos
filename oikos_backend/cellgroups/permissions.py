from rest_framework.permissions import BasePermission

from .access import (
    can_assign_area_leader,
    can_assign_cell_leader,
    can_access_member_care,
    can_bulk_transfer,
    can_create_cell_group,
    can_delete_care_check_in,
    can_edit_care_check_in,
    can_manage_attendance,
    can_manage_roster,
    can_view_first_timer_cell_activity,
    can_view_roster,
)


class CanCreateCellGroup(BasePermission):
    message = "You do not have permission to create a Cell Group."

    def has_permission(self, request, view):
        return can_create_cell_group(request.user)


class CanViewCellRoster(BasePermission):
    message = "You do not have permission to view this Cell Group roster."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_active)

    def has_object_permission(self, request, view, cell_group):
        return can_view_roster(request.user, cell_group)


class CanManageCellRoster(CanViewCellRoster):
    message = "You do not have permission to manage this Cell Group roster."

    def has_object_permission(self, request, view, cell_group):
        return can_manage_roster(request.user, cell_group)


class CanManageCellAttendance(CanViewCellRoster):
    message = "You do not have permission to manage this Cell Group's attendance."

    def has_object_permission(self, request, view, cell_group):
        return can_manage_attendance(request.user, cell_group)


class CanViewFirstTimerCellActivity(BasePermission):
    message = "You do not have permission to view this first-timer's cell activity."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_active)

    def has_object_permission(self, request, view, first_timer):
        return can_view_first_timer_cell_activity(request.user, first_timer)


class CanAccessMemberCare(BasePermission):
    message = "You do not have permission to access this member's care history."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_active)

    def has_object_permission(self, request, view, member):
        return can_access_member_care(request.user, member)


class CanEditCareCheckIn(BasePermission):
    message = "Only the scoped check-in creator may edit this check-in."

    def has_object_permission(self, request, view, check_in):
        return can_edit_care_check_in(request.user, check_in)


class CanDeleteCareCheckIn(BasePermission):
    message = "Only an Admin may delete a care check-in."

    def has_permission(self, request, view):
        return can_delete_care_check_in(request.user)


class CanBulkTransferMembers(CanViewCellRoster):
    message = "You do not have permission to transfer members to this Cell Group."

    def has_object_permission(self, request, view, cell_group):
        return can_bulk_transfer(request.user, cell_group)


class CanAssignCellLeader(CanViewCellRoster):
    message = "You do not have permission to assign this Cell Group's leader."

    def has_object_permission(self, request, view, cell_group):
        return can_assign_cell_leader(request.user, cell_group)


class CanAssignAreaLeader(BasePermission):
    message = "You do not have permission to assign Area Leaders."

    def has_permission(self, request, view):
        return can_assign_area_leader(request.user)
