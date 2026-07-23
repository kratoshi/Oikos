from rest_framework.permissions import BasePermission

from .access import (
    can_bulk_transfer,
    can_create_cell_group,
    can_manage_roster,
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


class CanBulkTransferMembers(CanViewCellRoster):
    message = "You do not have permission to transfer members to this Cell Group."

    def has_object_permission(self, request, view, cell_group):
        return can_bulk_transfer(request.user, cell_group)
