from rest_framework import serializers


class StrictFieldsSerializer(serializers.Serializer):
    """Reject undeclared input instead of silently ignoring internal fields."""

    def to_internal_value(self, data):
        if hasattr(data, "keys"):
            unknown_fields = set(data.keys()) - set(self.fields)
            if unknown_fields:
                raise serializers.ValidationError(
                    {
                        field: ["This field is not allowed."]
                        for field in sorted(unknown_fields)
                    }
                )
        return super().to_internal_value(data)
