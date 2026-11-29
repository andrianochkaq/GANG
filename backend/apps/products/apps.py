from django.apps import AppConfig


class ProductsConfig(AppConfig):
    name = "apps.products"

    def ready(self):
        from apps.accounts.services.merge import register_merge_handler

        from .account_merge import merge_product_data

        register_merge_handler(merge_product_data)
