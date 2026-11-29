"""Moves the recipes of a merged account to the account that stays."""

from .models import Recipe


def merge_recipe_data(target, source):
    """Give ``target`` every recipe of ``source``; ingredients and steps follow."""
    Recipe.objects.filter(user=source).update(user=target)
