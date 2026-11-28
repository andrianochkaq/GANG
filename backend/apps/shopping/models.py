"""Shopping models: lists that belong to a fridge, and what is on them.

A fridge can have several lists and every active member sees all of them.
A list that is no longer needed is archived, not deleted, and then it can
only be read. An item says what to buy and how much; ``position`` is its
place in the list, and ``bought_by`` is who ticked it off.

``source_recipe_id`` remembers the recipe an item came from. It is a plain
id until the recipe journal exists, so it is not a foreign key yet.
"""

import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.products.models import ProductUnit


class ShoppingList(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    fridge = models.ForeignKey(
        "fridges.Fridge",
        on_delete=models.CASCADE,
        related_name="shopping_lists",
    )
    name = models.CharField(max_length=100)
    is_archived = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["created_at", "id"]

    def __str__(self):
        return self.name


class ShoppingItem(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    shopping_list = models.ForeignKey(
        ShoppingList,
        on_delete=models.CASCADE,
        related_name="items",
    )
    name = models.CharField(max_length=120)
    catalog_product = models.ForeignKey(
        "products.CatalogProduct",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    quantity = models.DecimalField(max_digits=12, decimal_places=3)
    unit = models.CharField(max_length=4, choices=ProductUnit.choices)
    is_bought = models.BooleanField(default=False)
    bought_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    source_recipe_id = models.UUIDField(null=True, blank=True)
    position = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["position", "created_at", "id"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity__gt=0),
                name="shopping_item_quantity_positive",
            ),
        ]

    def __str__(self):
        return self.name
