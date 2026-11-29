"""Moves the AI Chef chats of a merged account to the account that stays."""

from .models import ChefConversation, ChefRecipeView


def merge_chef_data(target, source):
    """Give ``target`` the conversations and the viewed recipes of ``source``."""
    ChefConversation.objects.filter(user=source).update(user=target)
    ChefRecipeView.objects.filter(user=source).update(user=target)
