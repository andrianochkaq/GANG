from django.apps import AppConfig


class ChefConfig(AppConfig):
    name = "apps.chef"

    def ready(self):
        from apps.accounts.services.merge import register_merge_handler

        from .account_merge import merge_chef_data

        register_merge_handler(merge_chef_data)
