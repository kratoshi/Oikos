from django.utils import timezone
from rest_framework import serializers

from core.serializers import StrictFieldsSerializer

from .models import FollowUpNote, FollowUpRecord, FollowUpStage
from .utils import is_follow_up_overdue


class NoteAuthorSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    username = serializers.CharField(read_only=True)


class FollowUpNoteSerializer(serializers.ModelSerializer):
    authored_by = NoteAuthorSerializer(read_only=True)

    class Meta:
        model = FollowUpNote
        fields = ("id", "body", "authored_by", "created_at")
        read_only_fields = fields


class FollowUpSummarySerializer(serializers.ModelSerializer):
    stage_display = serializers.CharField(source="get_stage_display", read_only=True)
    days_in_stage = serializers.SerializerMethodField()
    overdue = serializers.SerializerMethodField()

    class Meta:
        model = FollowUpRecord
        fields = (
            "id",
            "stage",
            "stage_display",
            "stage_changed_at",
            "days_in_stage",
            "overdue",
            "updated_at",
        )
        read_only_fields = fields

    def get_days_in_stage(self, follow_up):
        elapsed = timezone.now() - follow_up.stage_changed_at
        return max(elapsed.days, 0)

    def get_overdue(self, follow_up):
        return is_follow_up_overdue(follow_up)


class FollowUpDetailSerializer(FollowUpSummarySerializer):
    notes = FollowUpNoteSerializer(many=True, read_only=True)

    class Meta(FollowUpSummarySerializer.Meta):
        fields = FollowUpSummarySerializer.Meta.fields + ("notes",)


class FollowUpStageUpdateSerializer(StrictFieldsSerializer):
    stage = serializers.ChoiceField(choices=FollowUpStage.choices)

    def validate_stage(self, value):
        if value in {FollowUpStage.ASSIGNED, FollowUpStage.INTEGRATED}:
            raise serializers.ValidationError(
                "This stage requires the Cell Group assignment/integration flow."
            )
        return value


class CreateFollowUpNoteSerializer(StrictFieldsSerializer):
    body = serializers.CharField(trim_whitespace=True, allow_blank=False)
