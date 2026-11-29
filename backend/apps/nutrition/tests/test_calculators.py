from datetime import date
from decimal import Decimal

import pytest

from apps.nutrition.calculators import (
    ACTIVITY_FACTORS,
    GOAL_KCAL_FACTORS,
    CalculatorInputError,
    NutritionGoals,
    calculate_age,
    calculate_basal_metabolic_rate,
    calculate_nutrition_goals,
    calculate_water_goal_ml,
)

# A man of 80 kg, 180 cm, 30 years: the rate at rest is 1780 kcal.
MAN = {"weight_kg": 80, "height_cm": 180, "age_years": 30, "gender": "male"}
# A woman of 60 kg, 165 cm, 25 years: the rate at rest is 1345.25 kcal.
WOMAN = {"weight_kg": 60, "height_cm": 165, "age_years": 25, "gender": "female"}


@pytest.mark.parametrize(
    "weight_kg, expected_ml",
    [
        (60, 1800),
        ("72.5", 2200),
        (Decimal("70.3"), 2100),
        (70.4, 2100),
        (95, 2850),
    ],
)
def test_water_is_30_ml_per_kg_rounded_to_50_ml(weight_kg, expected_ml):
    assert calculate_water_goal_ml(weight_kg) == expected_ml


def test_water_rounds_half_up_to_the_next_50_ml():
    # 71.67 kg is 2150.1 ml, 71.65 kg is 2149.5 ml
    assert calculate_water_goal_ml("71.65") == 2150
    assert calculate_water_goal_ml("71.67") == 2150
    assert calculate_water_goal_ml("72.5") == 2200


@pytest.mark.parametrize("weight_kg", [0, -5, "abc", None, float("nan")])
def test_water_needs_a_weight_above_zero(weight_kg):
    with pytest.raises(CalculatorInputError):
        calculate_water_goal_ml(weight_kg)


def test_basal_rate_of_a_man():
    assert calculate_basal_metabolic_rate(**MAN) == Decimal("1780")


def test_basal_rate_of_a_woman():
    assert calculate_basal_metabolic_rate(**WOMAN) == Decimal("1345.25")


@pytest.mark.parametrize("gender", ["unset", "", None, "other"])
def test_basal_rate_needs_a_known_sex(gender):
    with pytest.raises(CalculatorInputError):
        calculate_basal_metabolic_rate(80, 180, 30, gender)


@pytest.mark.parametrize("field_name", ["weight_kg", "height_cm", "age_years"])
def test_basal_rate_needs_every_number_above_zero(field_name):
    numbers = dict(MAN, **{field_name: 0})

    with pytest.raises(CalculatorInputError):
        calculate_basal_metabolic_rate(**numbers)


@pytest.mark.parametrize(
    "activity_level, expected",
    [
        ("sedentary", NutritionGoals(kcal=2136, protein_g=128, fat_g=59, carbs_g=273)),
        ("light", NutritionGoals(kcal=2448, protein_g=128, fat_g=68, carbs_g=331)),
        ("moderate", NutritionGoals(kcal=2759, protein_g=128, fat_g=77, carbs_g=389)),
        ("active", NutritionGoals(kcal=3071, protein_g=128, fat_g=85, carbs_g=449)),
        (
            "very_active",
            NutritionGoals(kcal=3382, protein_g=128, fat_g=94, carbs_g=506),
        ),
    ],
)
def test_every_activity_level_scales_the_calories(activity_level, expected):
    goals = calculate_nutrition_goals(
        **MAN, activity_level=activity_level, goal="maintain"
    )

    assert goals == expected


def test_every_activity_level_has_a_test():
    assert set(ACTIVITY_FACTORS) == {
        "sedentary",
        "light",
        "moderate",
        "active",
        "very_active",
    }


@pytest.mark.parametrize(
    "person, goal, expected",
    [
        (MAN, "lose", NutritionGoals(kcal=2345, protein_g=160, fat_g=78, carbs_g=251)),
        (
            MAN,
            "maintain",
            NutritionGoals(kcal=2759, protein_g=128, fat_g=77, carbs_g=389),
        ),
        (MAN, "gain", NutritionGoals(kcal=3035, protein_g=144, fat_g=84, carbs_g=426)),
        (
            WOMAN,
            "lose",
            NutritionGoals(kcal=1572, protein_g=120, fat_g=52, carbs_g=156),
        ),
        (
            WOMAN,
            "maintain",
            NutritionGoals(kcal=1850, protein_g=96, fat_g=51, carbs_g=252),
        ),
        (
            WOMAN,
            "gain",
            NutritionGoals(kcal=2035, protein_g=108, fat_g=57, carbs_g=273),
        ),
    ],
)
def test_every_goal_changes_calories_protein_and_fat(person, goal, expected):
    activity_level = "moderate" if person is MAN else "light"

    goals = calculate_nutrition_goals(
        **person, activity_level=activity_level, goal=goal
    )

    assert goals == expected


def test_every_weight_goal_has_a_test():
    assert set(GOAL_KCAL_FACTORS) == {"lose", "maintain", "gain"}


@pytest.mark.parametrize("goal", ["lose", "maintain", "gain"])
def test_protein_stays_between_1_6_and_2_g_per_kg(goal):
    goals = calculate_nutrition_goals(**MAN, activity_level="moderate", goal=goal)

    assert 1.6 * 80 <= goals.protein_g <= 2.0 * 80


@pytest.mark.parametrize("goal", ["lose", "maintain", "gain"])
def test_fat_stays_between_25_and_30_percent_of_the_calories(goal):
    goals = calculate_nutrition_goals(**MAN, activity_level="moderate", goal=goal)

    fat_share = goals.fat_g * 9 / goals.kcal
    assert 0.25 - 0.005 <= fat_share <= 0.30 + 0.005


@pytest.mark.parametrize("goal", ["lose", "maintain", "gain"])
def test_the_macros_add_up_to_the_calories(goal):
    goals = calculate_nutrition_goals(**WOMAN, activity_level="light", goal=goal)

    macro_kcal = goals.protein_g * 4 + goals.fat_g * 9 + goals.carbs_g * 4
    assert abs(macro_kcal - goals.kcal) <= 2


def test_losing_weight_takes_15_percent_off_and_gaining_adds_10():
    keep = calculate_nutrition_goals(**MAN, activity_level="moderate", goal="maintain")
    lose = calculate_nutrition_goals(**MAN, activity_level="moderate", goal="lose")
    gain = calculate_nutrition_goals(**MAN, activity_level="moderate", goal="gain")

    assert lose.kcal == round(keep.kcal * 0.85)
    assert gain.kcal == round(keep.kcal * 1.10)


def test_carbs_do_not_go_below_zero():
    goals = calculate_nutrition_goals(
        weight_kg=120,
        height_cm=100,
        age_years=80,
        gender="female",
        activity_level="sedentary",
        goal="lose",
    )

    assert goals == NutritionGoals(kcal=1289, protein_g=240, fat_g=43, carbs_g=0)


def test_nutrition_accepts_decimal_and_text_numbers():
    goals = calculate_nutrition_goals(
        weight_kg=Decimal("80.0"),
        height_cm="180",
        age_years=30,
        gender="male",
        activity_level="moderate",
        goal="maintain",
    )

    assert goals.kcal == 2759


def test_nutrition_needs_a_known_activity_level_and_goal():
    with pytest.raises(CalculatorInputError):
        calculate_nutrition_goals(**MAN, activity_level="extreme", goal="maintain")
    with pytest.raises(CalculatorInputError):
        calculate_nutrition_goals(**MAN, activity_level="light", goal="bulk")
    with pytest.raises(CalculatorInputError):
        calculate_nutrition_goals(**MAN, activity_level=None, goal="maintain")


def test_nutrition_needs_a_known_sex():
    person = dict(MAN, gender="unset")

    with pytest.raises(CalculatorInputError):
        calculate_nutrition_goals(**person, activity_level="light", goal="maintain")


def test_age_counts_whole_years_from_the_year_of_birth():
    assert calculate_age(1990, today=date(2026, 11, 29)) == 36
    assert calculate_age("2000", today=date(2026, 1, 1)) == 26
