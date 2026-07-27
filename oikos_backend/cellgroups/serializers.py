from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import serializers

from accounts.roles import UserRole
from core.serializers import StrictFieldsSerializer
from followup.models import FollowUpStage

from .models import (
    AttendanceRecord,
    CareCheckIn,
    CellGroup,
    CellMember,
    CellMembership,
    CellMemberSource,
    CellMemberStatus,
    MeetingDay,
    MemberStatusTransition,
    Notification,
)
from .access import can_delete_care_check_in, can_edit_care_check_in


class CellLeaderSummarySerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    username = serializers.CharField(read_only=True)
    first_name = serializers.CharField(read_only=True)
    last_name = serializers.CharField(read_only=True)


class BasicCellGroupSerializer(serializers.ModelSerializer):
    leader = CellLeaderSummarySerializer(read_only=True)
    area_leader = CellLeaderSummarySerializer(read_only=True)

    class Meta:
        model = CellGroup
        fields = (
            "id",
            "name",
            "leader",
            "area_leader",
            "meeting_day",
            "meeting_time",
            "location",
            "capacity",
        )
        read_only_fields = fields


class CellGroupSerializer(BasicCellGroupSerializer):
    current_member_count = serializers.IntegerField(read_only=True)

    class Meta(BasicCellGroupSerializer.Meta):
        fields = BasicCellGroupSerializer.Meta.fields + (
            "current_member_count",
            "created_at",
            "updated_at",
        )


class CreateCellGroupSerializer(StrictFieldsSerializer):
    name = serializers.CharField(max_length=255, trim_whitespace=True)
    leader_id = serializers.PrimaryKeyRelatedField(
        source="leader",
        queryset=get_user_model().objects.filter(
            role__in=(UserRole.CELL_LEADER, UserRole.AREA_LEADER),
            is_active=True,
        ),
    )
    area_leader_id = serializers.PrimaryKeyRelatedField(
        source="area_leader",
        queryset=get_user_model().objects.filter(
            role=UserRole.AREA_LEADER,
            is_active=True,
        ),
        required=False,
        allow_null=True,
    )
    meeting_day = serializers.ChoiceField(choices=MeetingDay.choices)
    meeting_time = serializers.TimeField()
    location = serializers.CharField(trim_whitespace=True)
    capacity = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )

    def validate(self, attrs):
        user = self.context["request"].user
        leader = attrs["leader"]
        area_leader = attrs.get("area_leader")

        if user.role == UserRole.AREA_LEADER:
            if area_leader is not None and area_leader.pk != user.pk:
                raise serializers.ValidationError(
                    {
                        "area_leader_id": (
                            "Area Leaders may create cells only under their own "
                            "supervision."
                        )
                    }
                )
            attrs["area_leader"] = user
            area_leader = user

        if (
            leader.role == UserRole.AREA_LEADER
            and (area_leader is None or leader.pk != area_leader.pk)
        ):
            raise serializers.ValidationError(
                {
                    "leader_id": (
                        "An Area Leader may lead only a cell they supervise."
                    )
                }
            )
        return attrs


class LeadershipOptionSerializer(CellLeaderSummarySerializer):
    role = serializers.CharField(read_only=True)


class AssignCellLeaderSerializer(StrictFieldsSerializer):
    leader_id = serializers.PrimaryKeyRelatedField(
        source="leader",
        queryset=get_user_model().objects.filter(
            role__in=(UserRole.CELL_LEADER, UserRole.AREA_LEADER),
            is_active=True,
        ),
    )

    def validate(self, attrs):
        leader = attrs["leader"]
        cell_group = self.context["cell_group"]
        if (
            leader.role == UserRole.AREA_LEADER
            and leader.pk != cell_group.area_leader_id
        ):
            raise serializers.ValidationError(
                {
                    "leader_id": (
                        "An Area Leader may lead only a cell they supervise."
                    )
                }
            )
        return attrs


class AssignAreaLeaderSerializer(StrictFieldsSerializer):
    area_leader_id = serializers.PrimaryKeyRelatedField(
        source="area_leader",
        queryset=get_user_model().objects.filter(
            role=UserRole.AREA_LEADER,
            is_active=True,
        ),
    )


class CellMembershipSummarySerializer(serializers.ModelSerializer):
    cell_group = BasicCellGroupSerializer(read_only=True)
    retention_started_at = serializers.DateTimeField(
        source="started_at",
        read_only=True,
    )

    class Meta:
        model = CellMembership
        fields = (
            "id",
            "cell_group",
            "started_at",
            "retention_started_at",
            "is_retained",
            "retained_at",
        )
        read_only_fields = fields


class CellMemberSerializer(serializers.ModelSerializer):
    first_timer_reference = serializers.UUIDField(
        source="first_timer.reference",
        read_only=True,
        allow_null=True,
    )
    current_membership = serializers.SerializerMethodField()
    show_first_timer_badge = serializers.SerializerMethodField()

    class Meta:
        model = CellMember
        fields = (
            "id",
            "name",
            "phone",
            "source",
            "show_first_timer_badge",
            "first_timer_reference",
            "joined_date",
            "status",
            "status_updated_at",
            "current_membership",
        )
        read_only_fields = fields

    def get_current_membership(self, member):
        membership = member.current_membership
        if membership is None:
            return None
        return CellMembershipSummarySerializer(membership).data

    def get_show_first_timer_badge(self, member):
        return bool(
            member.source == CellMemberSource.FIRST_TIMER
            and member.first_timer is not None
            and member.first_timer.follow_up.stage != FollowUpStage.INTEGRATED
        )


class CreateExistingCellMemberSerializer(StrictFieldsSerializer):
    name = serializers.CharField(max_length=255, trim_whitespace=True)
    phone = serializers.CharField(
        max_length=32,
        trim_whitespace=True,
        required=False,
        allow_blank=True,
        default="",
    )
    joined_date = serializers.DateField(required=False)


class AssignFirstTimerSerializer(StrictFieldsSerializer):
    first_timer_reference = serializers.UUIDField()


class UpdateCellMemberStatusSerializer(StrictFieldsSerializer):
    status = serializers.ChoiceField(
        choices=(
            (CellMemberStatus.ACTIVE, CellMemberStatus.ACTIVE.label),
            (CellMemberStatus.INACTIVE, CellMemberStatus.INACTIVE.label),
        )
    )


class BulkTransferMembersSerializer(StrictFieldsSerializer):
    member_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=False,
    )

    def validate_member_ids(self, value):
        if len(value) != len(set(value)):
            raise serializers.ValidationError("Member IDs must be unique.")
        return value


class AssignmentResultSerializer(serializers.Serializer):
    member = CellMemberSerializer(read_only=True)
    assigned = serializers.BooleanField(read_only=True)
    reassigned = serializers.BooleanField(read_only=True)
    retention_restarted = serializers.BooleanField(read_only=True)
    capacity_warning = serializers.CharField(
        read_only=True,
        allow_null=True,
    )


class TransferResultSerializer(serializers.Serializer):
    members = CellMemberSerializer(many=True, read_only=True)
    transferred_count = serializers.IntegerField(read_only=True)
    retention_restarted_references = serializers.ListField(
        child=serializers.UUIDField(),
        read_only=True,
    )
    capacity_warning = serializers.CharField(
        read_only=True,
        allow_null=True,
    )


class AttendanceQuerySerializer(StrictFieldsSerializer):
    date = serializers.DateField(required=True)


class SubmitAttendanceSerializer(StrictFieldsSerializer):
    meeting_date = serializers.DateField()
    present_member_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=True,
    )

    def validate_present_member_ids(self, value):
        if len(value) != len(set(value)):
            raise serializers.ValidationError("Member IDs must be unique.")
        return value


class AttendanceRecordSerializer(serializers.Serializer):
    membership_id = serializers.IntegerField(read_only=True)
    member_id = serializers.IntegerField(read_only=True)
    member_name = serializers.CharField(read_only=True)
    member_status = serializers.CharField(read_only=True)
    member_source = serializers.CharField(read_only=True)
    present = serializers.BooleanField(read_only=True, allow_null=True)


class AttendanceSubmissionSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True, allow_null=True)
    cell_group_id = serializers.IntegerField(read_only=True)
    meeting_date = serializers.DateField(read_only=True)
    submitted = serializers.BooleanField(read_only=True)
    first_submitted_at = serializers.DateTimeField(
        read_only=True,
        allow_null=True,
    )
    updated_at = serializers.DateTimeField(read_only=True, allow_null=True)
    editable_until = serializers.DateTimeField(read_only=True, allow_null=True)
    is_editable = serializers.BooleanField(read_only=True)
    records = AttendanceRecordSerializer(many=True, read_only=True)


class CreateCareCheckInSerializer(StrictFieldsSerializer):
    check_in_date = serializers.DateField(
        required=False,
        default=timezone.localdate,
    )
    notes = serializers.CharField(trim_whitespace=True)


class UpdateCareCheckInSerializer(StrictFieldsSerializer):
    check_in_date = serializers.DateField(required=False)
    notes = serializers.CharField(required=False, trim_whitespace=True)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError(
                {"detail": "Provide a check-in date or notes to update."}
            )
        return attrs


class CareCheckInSerializer(serializers.ModelSerializer):
    membership_id = serializers.IntegerField(read_only=True)
    cell_group = BasicCellGroupSerializer(
        source="membership.cell_group",
        read_only=True,
    )
    checked_in_by = CellLeaderSummarySerializer(read_only=True)
    can_edit = serializers.SerializerMethodField()
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = CareCheckIn
        fields = (
            "id",
            "membership_id",
            "cell_group",
            "checked_in_by",
            "check_in_date",
            "notes",
            "member_status_at_time",
            "created_at",
            "updated_at",
            "can_edit",
            "can_delete",
        )
        read_only_fields = fields

    def get_can_edit(self, check_in):
        request = self.context.get("request")
        return bool(
            request
            and can_edit_care_check_in(request.user, check_in)
        )

    def get_can_delete(self, check_in):
        request = self.context.get("request")
        return bool(
            request
            and can_delete_care_check_in(request.user)
        )


class CellActivityMemberSerializer(serializers.ModelSerializer):
    class Meta:
        model = CellMember
        fields = ("id", "name", "phone", "source")
        read_only_fields = fields


class CellActivityAttendanceSerializer(serializers.ModelSerializer):
    membership_id = serializers.IntegerField(read_only=True)
    meeting_date = serializers.DateField(
        source="submission.meeting_date",
        read_only=True,
    )
    meeting_at = serializers.DateTimeField(
        source="submission.meeting_at",
        read_only=True,
    )
    cell_group = BasicCellGroupSerializer(
        source="membership.cell_group",
        read_only=True,
    )

    class Meta:
        model = AttendanceRecord
        fields = (
            "id",
            "membership_id",
            "cell_group",
            "meeting_date",
            "meeting_at",
            "present",
        )
        read_only_fields = fields


class CellActivityStatusTransitionSerializer(serializers.ModelSerializer):
    changed_by = CellLeaderSummarySerializer(read_only=True)
    cell_group = serializers.SerializerMethodField()

    class Meta:
        model = MemberStatusTransition
        fields = (
            "id",
            "old_status",
            "new_status",
            "source",
            "changed_at",
            "changed_by",
            "cell_group",
        )
        read_only_fields = fields

    def get_cell_group(self, transition):
        if transition.attendance_submission_id is None:
            return None
        return BasicCellGroupSerializer(
            transition.attendance_submission.cell_group
        ).data


class FirstTimerCellActivitySerializer(serializers.Serializer):
    first_timer_reference = serializers.UUIDField(
        source="first_timer.reference",
        read_only=True,
    )
    member = CellActivityMemberSerializer(read_only=True)
    current_cell = serializers.SerializerMethodField()
    current_status = serializers.CharField(read_only=True, allow_null=True)
    is_retained = serializers.BooleanField(read_only=True)
    retained_at = serializers.DateTimeField(read_only=True, allow_null=True)
    limited_to_first_four_meetings = serializers.BooleanField(read_only=True)
    window_closed = serializers.BooleanField(read_only=True)
    attendance = CellActivityAttendanceSerializer(
        source="attendance_records",
        many=True,
        read_only=True,
    )
    status_transitions = CellActivityStatusTransitionSerializer(
        many=True,
        read_only=True,
    )
    check_ins = CareCheckInSerializer(
        source="care_check_ins",
        many=True,
        read_only=True,
    )

    def get_current_cell(self, activity):
        membership = activity["current_membership"]
        if membership is None:
            return None
        return BasicCellGroupSerializer(membership.cell_group).data


class CellMemberActivitySerializer(serializers.Serializer):
    member = CellActivityMemberSerializer(read_only=True)
    current_membership = CellMembershipSummarySerializer(read_only=True)
    current_status = serializers.CharField(read_only=True)
    is_retained = serializers.BooleanField(read_only=True)
    retained_at = serializers.DateTimeField(read_only=True, allow_null=True)
    attendance = CellActivityAttendanceSerializer(
        source="attendance_records",
        many=True,
        read_only=True,
    )
    status_transitions = CellActivityStatusTransitionSerializer(
        many=True,
        read_only=True,
    )
    check_ins = CareCheckInSerializer(
        source="care_check_ins",
        many=True,
        read_only=True,
    )


class NotificationMemberSerializer(serializers.ModelSerializer):
    class Meta:
        model = CellMember
        fields = ("id", "name", "status", "source")
        read_only_fields = fields


class NotificationSerializer(serializers.ModelSerializer):
    cell_member = NotificationMemberSerializer(read_only=True)
    cell_group = BasicCellGroupSerializer(read_only=True)
    email_delivery_status = serializers.CharField(
        source="email_outbox.status",
        read_only=True,
    )

    class Meta:
        model = Notification
        fields = (
            "id",
            "notification_type",
            "message",
            "cell_member",
            "cell_group",
            "is_read",
            "read_at",
            "email_delivery_status",
            "created_at",
        )
        read_only_fields = fields


class MarkNotificationReadSerializer(StrictFieldsSerializer):
    is_read = serializers.BooleanField()

    def validate_is_read(self, value):
        if not value:
            raise serializers.ValidationError(
                "This endpoint only marks notifications as read."
            )
        return value
