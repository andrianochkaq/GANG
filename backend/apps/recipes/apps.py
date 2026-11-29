from django.apps import AppConfig


class RecipesConfig(AppConfig):
    name = "apps.recipes"

    def ready(self):
        from apps.accounts.services.merge import register_merge_handler

        from .account_merge import merge_recipe_data

        register_merge_handler(merge_recipe_data)
