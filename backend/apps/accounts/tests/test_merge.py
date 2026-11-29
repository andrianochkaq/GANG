import pytest

from apps.accounts.models import Gender, ThemeColor, User, UserProfile
from apps.accounts.services import merge
from apps.accounts.services.merge import (
    MergeForbiddenError,
    check_can_merge,
    get_merge_handlers,
    merge_accounts,
    merge_one_to_one_row,
    register_merge_handler,
)

pytestmark = pytest.mark.django_db

PASSWORD = "correct-horse-battery"
OTHER_PASSWORD = "another-long-password"


def create_user(nickname, **fields):
    return User.objects.create_user(nickname, **fields)


@pytest.fixture
def isolated_handlers(monkeypatch):
    # The apps register their own handlers; these tests look at the registry only.
    monkeypatch.setattr(merge, "_merge_handlers", [])


@pytest.fixture
def target():
    return create_user("target", phone="+380501234567")


@pytest.fixture
def source():
    return create_user(
        "source",
        email="anna@example.com",
        is_email_verified=True,
        password=OTHER_PASSWORD,
    )


# --- the registry ---


def test_handlers_run_in_order_with_target_and_source(
    isolated_handlers, target, source
):
    calls = []
    register_merge_handler(lambda *users: calls.append(("first", *users)))
    register_merge_handler(lambda *users: calls.append(("second", *users)))

    merge_accounts(target, source)

    assert [call[0] for call in calls] == ["first", "second"]
    assert calls[0][1:] == (target, source)


def test_registering_a_handler_twice_keeps_one_copy(isolated_handlers):
    def handler(target, source):
        pass

    assert register_merge_handler(handler) is handler
    register_merge_handler(handler)

    assert get_merge_handlers() == (handler,)


def test_the_apps_have_registered_their_handlers():
    names = {handler.__name__ for handler in get_merge_handlers()}

    assert {
        "merge_fridge_data",
        "merge_product_data",
        "merge_shopping_data",
        "merge_chef_data",
        "merge_nutrition_data",
        "merge_receipt_data",
        "merge_notification_data",
    } <= names


def test_a_failing_handler_cancels_the_whole_merge(isolated_handlers, target, source):
    def move_name(target, source):
        User.objects.filter(pk=target.pk).update(name="Moved")

    def fail(target, source):
        raise RuntimeError("An app could not move its data.")

    register_merge_handler(move_name)
    register_merge_handler(fail)

    with pytest.raises(RuntimeError):
        merge_accounts(target, source)

    assert User.objects.filter(pk=source.pk).exists()
    assert User.objects.get(pk=target.pk).name == ""


# --- what may be merged ---


def test_the_source_is_deleted_and_the_target_stays(target, source):
    merge_accounts(target, source)

    assert not User.objects.filter(pk=source.pk).exists()
    assert User.objects.filter(pk=target.pk).exists()


@pytest.mark.parametrize(
    "fields",
    [{"is_staff": True}, {"is_superuser": True}, {"is_active": False}],
)
def test_a_staff_or_disabled_source_is_refused(target, fields):
    other = create_user("other", email="other@example.com", **fields)

    with pytest.raises(MergeForbiddenError):
        merge_accounts(target, other)

    assert User.objects.filter(pk=other.pk).exists()


def test_an_account_cannot_be_merged_into_itself(target):
    with pytest.raises(MergeForbiddenError):
        check_can_merge(target, target)


# --- contacts ---


def test_the_target_takes_the_email_and_its_password(target, source):
    merge_accounts(target, source)

    target.refresh_from_db()
    assert target.email == "anna@example.com"
    assert target.is_email_verified is True
    assert target.check_password(OTHER_PASSWORD)
    assert target.phone == "+380501234567"


def test_the_target_keeps_its_own_password(source):
    target = create_user("target", phone="+380501234567", password=PASSWORD)

    merge_accounts(target, source)

    target.refresh_from_db()
    assert target.check_password(PASSWORD)
    assert not target.check_password(OTHER_PASSWORD)


def test_the_target_keeps_its_own_contacts(source):
    target = create_user("target", email="mine@example.com", phone="+380501234567")
    source.phone = "+380671234567"
    source.save()

    merge_accounts(target, source)

    target.refresh_from_db()
    assert target.email == "mine@example.com"
    assert target.phone == "+380501234567"
    assert not User.objects.filter(phone="+380671234567").exists()


def test_an_unconfirmed_email_stays_behind(target):
    other = create_user("other", email="new@example.com", phone="+380671234567")

    merge_accounts(target, other)

    target.refresh_from_db()
    assert target.email is None
    assert target.is_email_verified is False


def test_the_target_takes_the_telegram_id(target):
    other = create_user("other", telegram_id=123456789)

    merge_accounts(target, other)

    target.refresh_from_db()
    assert target.telegram_id == 123456789


# --- settings ---


def test_unset_settings_come_from_the_source(target, source):
    source.name = "Анна"
    source.gender = Gender.FEMALE
    source.theme_color = ThemeColor.OCEAN
    source.is_onboarding_done = True
    source.save()

    merge_accounts(target, source)

    target.refresh_from_db()
    assert target.name == "Анна"
    assert target.gender == Gender.FEMALE
    assert target.theme_color == ThemeColor.OCEAN
    assert target.is_onboarding_done is True


def test_settings_the_target_has_set_are_kept(target, source):
    target.name = "Олена"
    target.gender = Gender.FEMALE
    target.theme_color = ThemeColor.SKY
    target.save()
    source.name = "Анна"
    source.gender = Gender.MALE
    source.theme_color = ThemeColor.OCEAN
    source.save()

    merge_accounts(target, source)

    target.refresh_from_db()
    assert target.name == "Олена"
    assert target.gender == Gender.FEMALE
    assert target.theme_color == ThemeColor.SKY


# --- one row per user ---


def test_a_profile_of_the_source_moves_when_the_target_has_none(target, source):
    UserProfile.objects.create(user=source, height_cm=170)

    merge_accounts(target, source)

    assert UserProfile.objects.get(user=target).height_cm == 170


def test_a_profile_with_only_defaults_is_replaced(target, source):
    UserProfile.objects.create(user=target)
    UserProfile.objects.create(user=source, height_cm=170)

    merge_accounts(target, source)

    assert UserProfile.objects.get(user=target).height_cm == 170
    assert UserProfile.objects.count() == 1


def test_a_profile_the_person_filled_in_is_kept(target, source):
    UserProfile.objects.create(user=target, height_cm=180)
    UserProfile.objects.create(user=source, height_cm=170)

    merge_accounts(target, source)

    assert UserProfile.objects.get(user=target).height_cm == 180
    assert UserProfile.objects.count() == 1


def test_merging_a_row_does_nothing_when_the_source_has_none(target, source):
    UserProfile.objects.create(user=target, height_cm=180)

    merge_one_to_one_row(UserProfile, target, source)

    assert UserProfile.objects.get(user=target).height_cm == 180
