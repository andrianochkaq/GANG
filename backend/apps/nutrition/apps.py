from django.apps import AppConfig


class NutritionConfig(AppConfig):
    name = "apps.nutrition"

    def ready(self):
        from apps.accounts.services.merge import register_merge_handler

        from .account_merge import merge_nutrition_data

        register_merge_handler(merge_nutrition_data)
