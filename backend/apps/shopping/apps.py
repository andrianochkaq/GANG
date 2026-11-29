from django.apps import AppConfig


class ShoppingConfig(AppConfig):
    name = "apps.shopping"

    def ready(self):
        from apps.accounts.services.merge import register_merge_handler

        from .account_merge import merge_shopping_data

        register_merge_handler(merge_shopping_data)
