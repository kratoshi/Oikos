from django.utils import timezone
from rest_framework import serializers

from core.serializers import StrictFieldsSerializer
from cellgroups.serializers import BasicCellGroupSerializer
from followup.models import FollowUpStage
from followup.serializers import (
    FollowUpDetailSerializer,
    FollowUpSummarySerializer,
)

from .models import FirstTimer


class PublicFirstTimerCreateSerializer(StrictFieldsSerializer):
    name = serializers.CharField(max_length=255, trim_whitespace=True)
    phone = serializers.CharField(max_length=32, trim_whitespace=True)
    email = serializers.EmailField(required=False, allow_blank=True, default="")
    address = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        trim_whitespace=True,
    )
    service_date = serializers.DateField(
        required=False,
        default=timezone.localdate,
    )
    how_heard = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        max_length=255,
        trim_whitespace=True,
    )
    invited_by = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        max_length=255,
        trim_whitespace=True,
    )


class FirstTimerFilterSerializer(serializers.Serializer):
    stage = serializers.ChoiceField(
        choices=FollowUpStage.choices,
        required=False,
    )
    cell_group_id = serializers.IntegerField(min_value=1, required=False)
    service_date_from = serializers.DateField(required=False)
    service_date_to = serializers.DateField(required=False)
    overdue = serializers.BooleanField(required=False)

    def validate(self, attrs):
        date_from = attrs.get("service_date_from")
        date_to = attrs.get("service_date_to")
        if date_from and date_to and date_from > date_to:
            raise serializers.ValidationError(
                {
                    "service_date_to": (
                        "The end of the service date range cannot be before "
                        "the start."
                    )
                }
            )
        return attrs


class FirstTimerCreatorSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    username = serializers.CharField(read_only=True)


class FirstTimerListSerializer(serializers.ModelSerializer):
    follow_up = FollowUpSummarySerializer(read_only=True)
    cell_group = serializers.SerializerMethodField()

    class Meta:
        model = FirstTimer
        fields = (
            "reference",
            "name",
            "phone",
            "email",
            "service_date",
            "cell_group",
            "follow_up",
        )
        read_only_fields = fields

    def get_cell_group(self, first_timer):
        try:
            member = first_timer.cell_member
        except FirstTimer.cell_member.RelatedObjectDoesNotExist:
            return None
        memberships = getattr(member, "current_memberships_cache", None)
        membership = memberships[0] if memberships else member.current_membership
        if membership is None:
            return None
        return BasicCellGroupSerializer(membership.cell_group).data


class FirstTimerDetailSerializer(serializers.ModelSerializer):
    created_by = FirstTimerCreatorSerializer(read_only=True)
    follow_up = FollowUpDetailSerializer(read_only=True)
    cell_group = serializers.SerializerMethodField()

    class Meta:
        model = FirstTimer
        fields = (
            "reference",
            "name",
            "phone",
            "email",
            "address",
            "service_date",
            "how_heard",
            "invited_by",
            "created_by",
            "intake_source",
            "created_at",
            "updated_at",
            "cell_group",
            "follow_up",
        )
        read_only_fields = fields

    def get_cell_group(self, first_timer):
        return FirstTimerListSerializer().get_cell_group(first_timer)
