from django.apps import AppConfig


class ReceiptsConfig(AppConfig):
    name = "apps.receipts"

    def ready(self):
        from apps.accounts.services.merge import register_merge_handler

        from .account_merge import merge_receipt_data

        register_merge_handler(merge_receipt_data)
