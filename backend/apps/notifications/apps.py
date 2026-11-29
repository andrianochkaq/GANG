from django.apps import AppConfig


class NotificationsConfig(AppConfig):
    name = "apps.notifications"

    def ready(self):
        from apps.accounts.services.merge import register_merge_handler

        from .account_merge import merge_notification_data

        register_merge_handler(merge_notification_data)
