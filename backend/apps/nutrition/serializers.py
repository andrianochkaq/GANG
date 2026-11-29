"""Serializers of the water API."""

from rest_framework import serializers

from .models import MAX_WATER_ENTRY_ML, WaterLog


class WaterEntrySerializer(serializers.ModelSerializer):
    """One drink as the client sees it."""

    class Meta:
        model = WaterLog
        fields = ["id", "amount_ml", "logged_at"]
        read_only_fields = fields


class WaterEntryCreateSerializer(serializers.Serializer):
    amount_ml = serializers.IntegerField(min_value=1, max_value=MAX_WATER_ENTRY_ML)


class WaterQuerySerializer(serializers.Serializer):
    """The optional day to show; today by default."""

    date = serializers.DateField(required=False)


class WaterStatusSerializer(serializers.Serializer):
    """A day's water.

    ``is_behind`` is true only for today, when the total is more than a
    glass under the pace that reaches the goal by the end of the active hours.
    """

    date = serializers.DateField()
    goal_ml = serializers.IntegerField()
    total_ml = serializers.IntegerField()
    expected_ml = serializers.IntegerField()
    is_goal_reached = serializers.BooleanField()
    is_behind = serializers.BooleanField()
    entries = WaterEntrySerializer(many=True)


class WaterEntryCreateResponseSerializer(serializers.Serializer):
    entry = WaterEntrySerializer()
    status = WaterStatusSerializer()
