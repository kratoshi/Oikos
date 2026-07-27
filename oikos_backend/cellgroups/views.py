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
from .models import CareCheckIn, CellGroup, CellMember, CellMembership, Notification
from .permissions import (
    CanAccessMemberCare,
    CanAssignAreaLeader,
    CanAssignCellLeader,
    CanBulkTransferMembers,
    CanCreateCellGroup,
    CanManageCellAttendance,
    CanManageCellRoster,
    CanDeleteCareCheckIn,
    CanEditCareCheckIn,
    CanViewCellRoster,
    CanViewFirstTimerCellActivity,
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
    CellMemberActivitySerializer,
    CellMemberSerializer,
    CareCheckInSerializer,
    CreateCareCheckInSerializer,
    CreateCellGroupSerializer,
    CreateExistingCellMemberSerializer,
    LeadershipOptionSerializer,
    MarkNotificationReadSerializer,
    NotificationSerializer,
    SubmitAttendanceSerializer,
    TransferResultSerializer,
    FirstTimerCellActivitySerializer,
    UpdateCareCheckInSerializer,
    UpdateCellMemberStatusSerializer,
)
from .services import (
    assign_cell_group_area_leader,
    assign_cell_group_leader,
    assign_first_timer_to_cell,
    attendance_snapshot,
    change_member_status_manually,
    cell_member_activity,
    create_care_check_in,
    create_cell_group,
    create_existing_cell_member,
    first_timer_cell_activity,
    integrate_first_timer,
    mark_notification_read,
    submit_cell_attendance,
    soft_delete_care_check_in,
    transfer_members_to_cell,
    update_care_check_in,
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


class CellMemberActivityView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, member_id):
        member = get_object_or_404(CellMember, pk=member_id)
        permission = CanAccessMemberCare()
        if not permission.has_object_permission(request, self, member):
            self.permission_denied(request, message=permission.message)
        activity = cell_member_activity(member=member)
        return Response(
            CellMemberActivitySerializer(
                activity,
                context={"request": request},
            ).data
        )


class CellMemberCareCheckInListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get_member(self, request):
        member = get_object_or_404(
            CellMember.objects.prefetch_related("memberships__cell_group"),
            pk=self.kwargs["member_id"],
        )
        permission = CanAccessMemberCare()
        if not permission.has_object_permission(request, self, member):
            self.permission_denied(request, message=permission.message)
        return member

    def get(self, request, member_id):
        member = self.get_member(request)
        check_ins = (
            CareCheckIn.objects.filter(
                membership__member=member,
                deleted_at__isnull=True,
            )
            .select_related(
                "membership__cell_group__leader",
                "membership__cell_group__area_leader",
                "membership__member",
                "checked_in_by",
            )
            .order_by("check_in_date", "created_at", "id")
        )
        return Response(
            CareCheckInSerializer(
                check_ins,
                many=True,
                context={"request": request},
            ).data
        )

    def post(self, request, member_id):
        member = self.get_member(request)
        serializer = CreateCareCheckInSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            check_in = create_care_check_in(
                member=member,
                checked_in_by=request.user,
                **serializer.validated_data,
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        check_in = get_object_or_404(
            CareCheckIn.objects.select_related(
                "membership__cell_group__leader",
                "membership__cell_group__area_leader",
                "membership__member",
                "checked_in_by",
            ),
            pk=check_in.pk,
        )
        return Response(
            CareCheckInSerializer(
                check_in,
                context={"request": request},
            ).data,
            status=status.HTTP_201_CREATED,
        )


class CellMemberCareCheckInDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get_check_in(self):
        return get_object_or_404(
            CareCheckIn.objects.select_related(
                "membership__cell_group__leader",
                "membership__cell_group__area_leader",
                "membership__member",
                "checked_in_by",
            ),
            pk=self.kwargs["check_in_id"],
            membership__member_id=self.kwargs["member_id"],
            deleted_at__isnull=True,
        )

    def patch(self, request, member_id, check_in_id):
        check_in = self.get_check_in()
        permission = CanEditCareCheckIn()
        if not permission.has_object_permission(request, self, check_in):
            self.permission_denied(request, message=permission.message)
        serializer = UpdateCareCheckInSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            updated = update_care_check_in(
                check_in=check_in,
                **serializer.validated_data,
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        return Response(
            CareCheckInSerializer(
                updated,
                context={"request": request},
            ).data
        )

    def delete(self, request, member_id, check_in_id):
        permission = CanDeleteCareCheckIn()
        if not permission.has_permission(request, self):
            self.permission_denied(request, message=permission.message)
        check_in = self.get_check_in()
        try:
            soft_delete_care_check_in(
                check_in=check_in,
                deleted_by=request.user,
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        return Response(status=status.HTTP_204_NO_CONTENT)


class FirstTimerCellActivityView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, reference):
        first_timer = get_object_or_404(
            FirstTimer.objects.select_related("cell_member"),
            reference=reference,
        )
        permission = CanViewFirstTimerCellActivity()
        if not permission.has_object_permission(request, self, first_timer):
            self.permission_denied(request, message=permission.message)
        try:
            activity = first_timer_cell_activity(
                first_timer=first_timer,
                user=request.user,
            )
        except DjangoValidationError as error:
            raise_api_validation(error)
        return Response(
            FirstTimerCellActivitySerializer(
                activity,
                context={"request": request},
            ).data
        )


class NotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        notifications = (
            Notification.objects.filter(recipient=request.user)
            .select_related(
                "cell_member",
                "cell_group__leader",
                "cell_group__area_leader",
                "email_outbox",
            )
            .order_by("-created_at", "-id")
        )
        return Response(
            {
                "unread_count": notifications.filter(is_read=False).count(),
                "notifications": NotificationSerializer(
                    notifications,
                    many=True,
                ).data,
            }
        )


class NotificationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, notification_id):
        serializer = MarkNotificationReadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        notification = get_object_or_404(
            Notification.objects.select_related(
                "cell_member",
                "cell_group__leader",
                "cell_group__area_leader",
                "email_outbox",
            ),
            pk=notification_id,
            recipient=request.user,
        )
        notification = mark_notification_read(notification=notification)
        return Response(NotificationSerializer(notification).data)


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
