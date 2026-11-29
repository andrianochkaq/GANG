from django.apps import AppConfig


class FridgesConfig(AppConfig):
    name = "apps.fridges"

    def ready(self):
        from apps.accounts.services.merge import register_merge_handler

        from . import signals  # noqa: F401
        from .account_merge import merge_fridge_data

        register_merge_handler(merge_fridge_data)
