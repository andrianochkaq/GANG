"""Fill a development database with realistic data for the slow query log.

``python manage.py seed_performance_data`` makes 1000 users. Each one owns
a fridge with 200 items, and every item has one entry in the history of
quantities. Then use the app (or the tests in
``apps/products/tests/test_list_performance.py``) and read the statements
slower than 100 ms with ``docker compose logs db | grep duration``.

It only runs with ``DEBUG`` on and only once: the users are named
``loadtest00000``, ``loadtest00001`` and so on, and a second run stops
instead of adding more. Delete the rows or recreate the database to start
again.
"""

from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.fridges.models import Fridge, FridgeMembership, FridgeRole, MembershipStatus
from apps.products.models import (
    Category,
    FridgeItem,
    ProductUnit,
    StockMovement,
    StockReason,
)

NICKNAME_PREFIX = "loadtest"
DEFAULT_USER_COUNT = 1000
DEFAULT_ITEM_COUNT = 200
USERS_PER_BATCH = 50
EXPIRY_CYCLE_DAYS = 20
EXPIRY_SHIFT_DAYS = 3
FALLBACK_CATEGORIES = (
    ("dairy", "Молочне"),
    ("vegetables", "Овочі"),
    ("meat", "М'ясо"),
)


class Command(BaseCommand):
    help = "Make users with full fridges to look for slow queries (DEBUG only)."

    def add_arguments(self, parser):
        parser.add_argument("--users", type=int, default=DEFAULT_USER_COUNT)
        parser.add_argument("--items", type=int, default=DEFAULT_ITEM_COUNT)

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("This command only runs with DEBUG on.")
        user_count = options["users"]
        item_count = options["items"]
        if user_count < 1 or item_count < 1:
            raise CommandError("--users and --items must be at least 1.")
        if User.objects.filter(nickname__startswith=NICKNAME_PREFIX).exists():
            raise CommandError("The data is already there; see the module text.")
        categories = _find_categories()
        for first in range(0, user_count, USERS_PER_BATCH):
            last = min(first + USERS_PER_BATCH, user_count)
            with transaction.atomic():
                _seed_users(range(first, last), item_count, categories)
        self.stdout.write(
            f"Made {user_count} users, {user_count} fridges and "
            f"{user_count * item_count} items."
        )


def _find_categories():
    """Use the categories that are there, or make a few."""
    categories = list(Category.objects.all()[: len(FALLBACK_CATEGORIES)])
    if not categories:
        categories = [
            Category.objects.create(slug=slug, name=name)
            for slug, name in FALLBACK_CATEGORIES
        ]
    return categories


def _seed_users(positions, item_count, categories):
    users = [_build_user(position) for position in positions]
    User.objects.bulk_create(users)
    fridges = [
        Fridge(name=f"Холодильник {owner.nickname}", owner=owner) for owner in users
    ]
    Fridge.objects.bulk_create(fridges)
    FridgeMembership.objects.bulk_create(
        [
            FridgeMembership(
                fridge=fridge,
                user=fridge.owner,
                role=FridgeRole.OWNER,
                status=MembershipStatus.ACTIVE,
            )
            for fridge in fridges
        ]
    )
    for fridge in fridges:
        items = _build_items(fridge, item_count, categories)
        FridgeItem.objects.bulk_create(items)
        StockMovement.objects.bulk_create(_build_movements(fridge, items))


def _build_user(position):
    nickname = f"{NICKNAME_PREFIX}{position:05d}"
    return User(nickname=nickname, email=f"{nickname}@example.com")


def _build_items(fridge, item_count, categories):
    today = timezone.localdate()
    return [
        FridgeItem(
            fridge=fridge,
            category=categories[number % len(categories)],
            name=f"Продукт {number:03d}",
            quantity=Decimal("250"),
            unit=ProductUnit.GRAM,
            expires_at=today
            + timedelta(days=number % EXPIRY_CYCLE_DAYS - EXPIRY_SHIFT_DAYS),
            added_by=fridge.owner,
        )
        for number in range(item_count)
    ]


def _build_movements(fridge, items):
    return [
        StockMovement(
            fridge=fridge,
            item=item,
            item_name=item.name,
            unit=item.unit,
            delta=item.quantity,
            quantity_after=item.quantity,
            reason=StockReason.MANUAL,
            user=fridge.owner,
        )
        for item in items
    ]
