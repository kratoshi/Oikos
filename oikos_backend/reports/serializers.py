from rest_framework import serializers

from core.serializers import StrictFieldsSerializer


class ReportSummaryQuerySerializer(StrictFieldsSerializer):
    """The MVP summary has fixed reporting windows and accepts no filters."""


class RateSerializer(serializers.Serializer):
    numerator = serializers.IntegerField(read_only=True)
    denominator = serializers.IntegerField(read_only=True)
    percentage = serializers.FloatField(read_only=True, allow_null=True)


class ReportingPeriodsSerializer(serializers.Serializer):
    timezone = serializers.CharField(read_only=True)
    as_of = serializers.DateField(read_only=True)
    week_start = serializers.DateField(read_only=True)
    week_end = serializers.DateField(read_only=True)
    four_week_start = serializers.DateField(read_only=True)
    welfare_window_start = serializers.DateField(read_only=True)
    current_month_start = serializers.DateField(read_only=True)
    previous_month_start = serializers.DateField(read_only=True)


class ReportScopeSerializer(serializers.Serializer):
    role = serializers.CharField(read_only=True)
    level = serializers.CharField(read_only=True)
    cell_group_ids = serializers.ListField(
        child=serializers.IntegerField(),
        read_only=True,
    )


class FunnelStageSerializer(serializers.Serializer):
    stage = serializers.CharField(read_only=True)
    label = serializers.CharField(read_only=True)
    count = serializers.IntegerField(read_only=True)


class MonthlyConversionSerializer(serializers.Serializer):
    current = RateSerializer(read_only=True)
    previous = RateSerializer(read_only=True)
    change_percentage_points = serializers.FloatField(
        read_only=True,
        allow_null=True,
    )


class ConversionSerializer(serializers.Serializer):
    monthly = MonthlyConversionSerializer(read_only=True)
    all_time = RateSerializer(read_only=True)


class FirstTimerMetricsSerializer(serializers.Serializer):
    this_month_count = serializers.IntegerField(read_only=True)
    previous_month_count = serializers.IntegerField(read_only=True)
    funnel = FunnelStageSerializer(many=True, read_only=True)
    overdue_follow_ups = serializers.IntegerField(read_only=True)
    conversion = ConversionSerializer(read_only=True, required=False)
    retention = RateSerializer(read_only=True, required=False)


class ReportCellSummarySerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    name = serializers.CharField(read_only=True)


class StatusChangeEventSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    member_id = serializers.IntegerField(read_only=True)
    member_name = serializers.CharField(read_only=True)
    old_status = serializers.CharField(read_only=True)
    new_status = serializers.CharField(read_only=True)
    changed_at = serializers.DateTimeField(read_only=True)
    cell_group = ReportCellSummarySerializer(read_only=True)


class StatusChangesSerializer(serializers.Serializer):
    newly_at_risk = StatusChangeEventSerializer(many=True, read_only=True)
    newly_critical = StatusChangeEventSerializer(many=True, read_only=True)
    recovered_to_active = StatusChangeEventSerializer(
        many=True,
        read_only=True,
    )


class CellComparisonSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    name = serializers.CharField(read_only=True)
    current_member_count = serializers.IntegerField(read_only=True)
    weekly_attendance = RateSerializer(read_only=True)
    trailing_four_week_attendance = RateSerializer(read_only=True)
    at_risk_count = serializers.IntegerField(read_only=True)
    critical_count = serializers.IntegerField(read_only=True)
    welfare_check_in_completion = RateSerializer(read_only=True)


class NeedsAttentionMemberSerializer(serializers.Serializer):
    member_id = serializers.IntegerField(read_only=True)
    member_name = serializers.CharField(read_only=True)
    status = serializers.CharField(read_only=True)
    cell_group = ReportCellSummarySerializer(read_only=True)
    last_check_in_date = serializers.DateField(
        read_only=True,
        allow_null=True,
    )
    days_since_last_check_in = serializers.IntegerField(
        read_only=True,
        allow_null=True,
    )


class CurrentStatusSerializer(serializers.Serializer):
    at_risk = serializers.IntegerField(read_only=True)
    critical = serializers.IntegerField(read_only=True)


class AttendanceSummarySerializer(serializers.Serializer):
    weekly = RateSerializer(read_only=True)
    trailing_four_weeks = RateSerializer(read_only=True)


class CellMinistryMetricsSerializer(serializers.Serializer):
    current_status = CurrentStatusSerializer(read_only=True)
    attendance = AttendanceSummarySerializer(read_only=True)
    welfare_check_in_completion = RateSerializer(read_only=True)
    status_changes = StatusChangesSerializer(read_only=True)
    cells = CellComparisonSerializer(many=True, read_only=True)
    needs_attention = NeedsAttentionMemberSerializer(many=True, read_only=True)


class ReportSummarySerializer(serializers.Serializer):
    generated_at = serializers.DateTimeField(read_only=True)
    periods = ReportingPeriodsSerializer(read_only=True)
    scope = ReportScopeSerializer(read_only=True)
    first_timers = FirstTimerMetricsSerializer(read_only=True)
    cell_ministry = CellMinistryMetricsSerializer(
        read_only=True,
        required=False,
    )
