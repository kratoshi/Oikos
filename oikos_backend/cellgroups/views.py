from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Count, Prefetch, Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import (
    CanIntegrateFirstTimer,
    CanManageFirstTimerPipeline,
)
from accounts.roles import UserRole
from firsttimers.models import FirstTimer
from firsttimers.serializers import FirstTimerDetailSerializer

from .access import cell_groups_visible_to
from .models import CellGroup, CellMember, CellMembership
from .permissions import (
    CanAssignAreaLeader,
    CanAssignCellLeader,
    CanBulkTransferMembers,
    CanCreateCellGroup,
    CanManageCellAttendance,
    CanManageCellRoster,
    CanViewCellRoster,
)
from .serializers import (
    AssignAreaLeaderSerializer,
    AssignCellLeaderSerializer,
    AssignFirstTimerSerializer,
    AssignmentResultSerializer,
    AttendanceQuerySerializer,
    AttendanceSubmissionSerializer,
    BasicCellGroupSerializer,
    BulkTransferMembersSerializer,
    CellGroupSerializer,
    CellMemberSerializer,
    CreateCellGroupSerializer,
    CreateExistingCellMemberSerializer,
    LeadershipOptionSerializer,
    SubmitAttendanceSerializer,
    TransferResultSerializer,
    UpdateCellMemberStatusSerializer,
)
from .services import (
    assign_cell_group_area_leader,
    assign_cell_group_leader,
    assign_first_timer_to_cell,
    attendance_snapshot,
    change_member_status_manually,
    create_cell_group,
    create_existing_cell_member,
    integrate_first_timer,
    submit_cell_attendance,
    transfer_members_to_cell,
)


def cell_group_queryset():
    return (
        CellGroup.objects.select_related("leader", "area_leader")
        .annotate(
            current_member_count=Count(
                "memberships",
                filter=Q(memberships__ended_at__isnull=True),
                distinct=True,
            )
        )
        .order_by("name", "id")
    )


def member_queryset():
    current_memberships = CellMembership.objects.filter(
        ended_at__isnull=True
    ).select_related("cell_group__leader", "cell_group__area_leader")
    return CellMember.objects.select_related(
        "first_timer__follow_up"
    ).prefetch_related(
        Prefetch("memberships", queryset=current_memberships)
    )


def raise_api_validation(error):
    if hasattr(error, "message_dict"):
        raise ValidationError(error.message_dict)
    raise ValidationError(error.messages)


class CellGroupListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = cell_groups_visible_to(cell_group_queryset(), request.user)
        serializer_class = (
            BasicCellGroupSerializer
            if request.user.role
            in {UserRole.MEMBERSHIP_LEAD, UserRole.CALL_CENTRE_MEMBER}
            else CellGroupSerializer
        )
        return Response(serializer_class(queryset, many=True).data)

    def post(self, request):
        permission = CanCreateCellGroup()
        if not permission.has_permission(request, self):
            self.permission_denied(request, message=permission.message)

        serializer = CreateCellGroupSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        try:
            cell_group = create_cell_group(**serializer.validated_data)
        except DjangoValidationError as error:
            raise_api_validation(error)
        cell_group = get_object_or_404(cell_group_queryset(), pk=cell_group.pk)
        return Response(
            CellGroupSerializer(cell_group).data,
            status=status.HTTP_201_CREATED,
        )


class CellGroupDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, cell_group_id):
        cell_group = get_object_or_404(cell_group_queryset(), pk=cell_group_id)
        if not cell_groups_visible_to(
            CellGroup.objects.filter(pk=cell_group.pk),
            request.user,
        ).exists():
            self.permission_denied(
                request,
                message="You do not have permission to view this Cell Group.",
            )
        serializer_class = (
            BasicCellGroupSerializer
            if request.user.role
            in {UserRole.MEMBERSHIP_LEAD, UserRole.CALL_CENTRE_MEMBER}
            else CellGroupSerializer
        )
        return Response(serializer_class(cell_group).data)


class LeadershipOptionsView(APIView):
    permission_classes = [CanCreateCellGroup]

    def get(self, request):
        User = get_user_model()
        if request.user.role == UserRole.AREA_LEADER:
            queryset = User.objects.filter(
                Q(role=UserRole.CELL_LEADER) | Q(pk=request.user.pk),
                is_active=True,
            )
        else:
            queryset = User.objects.filter(
                role__in=(UserRole.CELL_LEADER, UserRole.AREA_LEADER),
                is_active=True,
            )
        queryset = queryset.order_by("first_name", "last_name", "username")
        return Response(LeadershipOptionSerializer(queryset, many=True).data)


class AssignCellLeaderView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, cell_group_id):
        cell_group = get_object_or_404(cell_group_queryset(), pk=cell_group_id)
        permission = CanAssignCellLeader()
        if not permission.has_object_permission(request, self, cell_group):
            self.permission_denied(request, message=permission.message)

        serializer = AssignCellLeaderSerializer(
            data=request.data,
            context={"cell_group": cell_group},
        )
        serializer.is_valid(raise_exception=True)
        try:
            cell_group = assign_cell_group_leader(
                cell_group=cell_group,
                leader=serializer.validated_data["leader"],
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        cell_group = get_object_or_404(cell_group_queryset(), pk=cell_group.pk)
        return Response(CellGroupSerializer(cell_group).data)


class AssignAreaLeaderView(APIView):
    permission_classes = [CanAssignAreaLeader]

    def post(self, request, cell_group_id):
        cell_group = get_object_or_404(cell_group_queryset(), pk=cell_group_id)
        serializer = AssignAreaLeaderSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            cell_group = assign_cell_group_area_leader(
                cell_group=cell_group,
                area_leader=serializer.validated_data["area_leader"],
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        cell_group = get_object_or_404(cell_group_queryset(), pk=cell_group.pk)
        return Response(CellGroupSerializer(cell_group).data)


class CellGroupMembersView(APIView):
    permission_classes = [IsAuthenticated]

    def get_cell_group(self):
        return get_object_or_404(cell_group_queryset(), pk=self.kwargs["cell_group_id"])

    def get(self, request, cell_group_id):
        cell_group = self.get_cell_group()
        permission = CanViewCellRoster()
        if not permission.has_object_permission(request, self, cell_group):
            self.permission_denied(request, message=permission.message)

        members = member_queryset().filter(
            memberships__cell_group=cell_group,
            memberships__ended_at__isnull=True,
        )
        return Response(CellMemberSerializer(members, many=True).data)

    def post(self, request, cell_group_id):
        cell_group = self.get_cell_group()
        permission = CanManageCellRoster()
        if not permission.has_object_permission(request, self, cell_group):
            self.permission_denied(request, message=permission.message)

        serializer = CreateExistingCellMemberSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            member = create_existing_cell_member(
                cell_group=cell_group,
                **serializer.validated_data,
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        member = get_object_or_404(member_queryset(), pk=member.pk)
        return Response(
            CellMemberSerializer(member).data,
            status=status.HTTP_201_CREATED,
        )


class CellGroupAttendanceView(APIView):
    permission_classes = [IsAuthenticated]

    def get_cell_group(self, request):
        cell_group = get_object_or_404(
            cell_group_queryset(),
            pk=self.kwargs["cell_group_id"],
        )
        permission = CanManageCellAttendance()
        if not permission.has_object_permission(request, self, cell_group):
            self.permission_denied(request, message=permission.message)
        return cell_group

    def get(self, request, cell_group_id):
        cell_group = self.get_cell_group(request)
        query = AttendanceQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        try:
            snapshot = attendance_snapshot(
                cell_group=cell_group,
                meeting_date=query.validated_data["date"],
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        return Response(AttendanceSubmissionSerializer(snapshot).data)

    def post(self, request, cell_group_id):
        cell_group = self.get_cell_group(request)
        serializer = SubmitAttendanceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            snapshot, created = submit_cell_attendance(
                cell_group=cell_group,
                meeting_date=serializer.validated_data["meeting_date"],
                present_member_ids=serializer.validated_data[
                    "present_member_ids"
                ],
                submitted_by=request.user,
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        return Response(
            AttendanceSubmissionSerializer(snapshot).data,
            status=(
                status.HTTP_201_CREATED
                if created
                else status.HTTP_200_OK
            ),
        )


class AssignFirstTimerView(APIView):
    permission_classes = [CanManageFirstTimerPipeline]

    def post(self, request, cell_group_id):
        cell_group = get_object_or_404(cell_group_queryset(), pk=cell_group_id)
        serializer = AssignFirstTimerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        first_timer = get_object_or_404(
            FirstTimer,
            reference=serializer.validated_data["first_timer_reference"],
        )
        try:
            result = assign_first_timer_to_cell(
                first_timer=first_timer,
                cell_group=cell_group,
                assigned_by=request.user,
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        return Response(AssignmentResultSerializer(result).data)


class IntegrateFirstTimerView(APIView):
    permission_classes = [CanIntegrateFirstTimer]

    def post(self, request, reference):
        first_timer = get_object_or_404(FirstTimer, reference=reference)
        try:
            integrated = integrate_first_timer(
                first_timer=first_timer,
                integrated_by=request.user,
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        integrated.refresh_from_db()
        return Response(FirstTimerDetailSerializer(integrated).data)


class CellMemberStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, member_id):
        member = get_object_or_404(member_queryset(), pk=member_id)
        membership = member.current_membership
        if membership is None:
            return Response(
                {"detail": "This member has no current Cell Membership."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        permission = CanManageCellRoster()
        if not permission.has_object_permission(
            request,
            self,
            membership.cell_group,
        ):
            self.permission_denied(request, message=permission.message)

        serializer = UpdateCellMemberStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            member, _ = change_member_status_manually(
                member=member,
                new_status=serializer.validated_data["status"],
                changed_by=request.user,
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        return Response(CellMemberSerializer(member).data)


class TransferMembersView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, cell_group_id):
        target_cell = get_object_or_404(cell_group_queryset(), pk=cell_group_id)
        permission = CanBulkTransferMembers()
        if not permission.has_object_permission(request, self, target_cell):
            self.permission_denied(request, message=permission.message)

        serializer = BulkTransferMembersSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        member_ids = serializer.validated_data["member_ids"]
        members = list(
            CellMember.objects.filter(pk__in=member_ids)
        )
        if len(members) != len(member_ids):
            raise ValidationError(
                {"member_ids": "One or more members do not exist."}
            )
        try:
            result = transfer_members_to_cell(
                members=members,
                target_cell=target_cell,
                transferred_by=request.user,
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        return Response(TransferResultSerializer(result).data)
