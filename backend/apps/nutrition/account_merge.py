"""Moves the water and food logs of a merged account to the account that stays."""

from .models import FoodLog, WaterLog


def merge_nutrition_data(target, source):
    """Give ``target`` every water and food entry of ``source``."""
    WaterLog.objects.filter(user=source).update(user=target)
    FoodLog.objects.filter(user=source).update(user=target)
