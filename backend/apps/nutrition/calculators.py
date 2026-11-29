"""Daily goals for water and nutrition, worked out from the profile.

Everything here is a plain function of numbers and strings: no database
and no Django. ``gender``, ``activity_level`` and ``goal`` are the values
of the accounts choices (``male``/``female``, ``sedentary`` ... ``lose``).

* Water: weight × 30 ml, rounded to 50 ml.
* Calories: the Mifflin–St Jeor basal rate × the activity factor, then
  -15 % to lose weight or +10 % to gain it.
* Protein: 1.6–2.0 g per kg (more while losing weight).
* Fat: 25–30 % of the calories (more while losing weight).
* Carbs: the calories that are left.

Every number is rounded half up, never to even.
"""

from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

WATER_ML_PER_KG = Decimal("30")
WATER_STEP_ML = Decimal("50")

ACTIVITY_FACTORS = {
    "sedentary": Decimal("1.2"),
    "light": Decimal("1.375"),
    "moderate": Decimal("1.55"),
    "active": Decimal("1.725"),
    "very_active": Decimal("1.9"),
}
GOAL_KCAL_FACTORS = {
    "lose": Decimal("0.85"),
    "maintain": Decimal("1"),
    "gain": Decimal("1.10"),
}
PROTEIN_G_PER_KG = {
    "lose": Decimal("2.0"),
    "maintain": Decimal("1.6"),
    "gain": Decimal("1.8"),
}
FAT_KCAL_SHARES = {
    "lose": Decimal("0.30"),
    "maintain": Decimal("0.25"),
    "gain": Decimal("0.25"),
}
SEX_OFFSETS_KCAL = {
    "male": Decimal("5"),
    "female": Decimal("-161"),
}
PROTEIN_KCAL_PER_G = Decimal("4")
FAT_KCAL_PER_G = Decimal("9")
CARBS_KCAL_PER_G = Decimal("4")


class CalculatorInputError(ValueError):
    """The numbers or choices given are not enough to work out a goal."""


@dataclass(frozen=True)
class NutritionGoals:
    """Daily calories in kcal and macros in grams."""

    kcal: int
    protein_g: int
    fat_g: int
    carbs_g: int


def calculate_age(birth_year, today=None):
    """Age in years from the year of birth only, so it can be a year off."""
    current_year = (today or date.today()).year
    return current_year - int(birth_year)


def calculate_water_goal_ml(weight_kg):
    """Daily water in ml: 30 ml per kg, rounded to the nearest 50 ml."""
    weight = _read_positive(weight_kg, "вагу")
    return _round_half_up(weight * WATER_ML_PER_KG, WATER_STEP_ML)


def calculate_basal_metabolic_rate(weight_kg, height_cm, age_years, gender):
    """Mifflin–St Jeor: kcal a day at rest, not rounded."""
    weight = _read_positive(weight_kg, "вагу")
    height = _read_positive(height_cm, "зріст")
    age = _read_positive(age_years, "вік")
    if gender not in SEX_OFFSETS_KCAL:
        raise CalculatorInputError("Для розрахунку потрібна стать.")
    base = Decimal("10") * weight + Decimal("6.25") * height - Decimal("5") * age
    return base + SEX_OFFSETS_KCAL[gender]


def calculate_nutrition_goals(
    weight_kg, height_cm, age_years, gender, activity_level, goal
):
    """Daily calories and macros for the person's weight goal."""
    if activity_level not in ACTIVITY_FACTORS:
        raise CalculatorInputError("Для розрахунку потрібен рівень активності.")
    if goal not in GOAL_KCAL_FACTORS:
        raise CalculatorInputError("Для розрахунку потрібна ціль.")
    weight = _read_positive(weight_kg, "вагу")
    rate = calculate_basal_metabolic_rate(weight, height_cm, age_years, gender)
    kcal = _round_half_up(
        rate * ACTIVITY_FACTORS[activity_level] * GOAL_KCAL_FACTORS[goal]
    )
    protein_g = _round_half_up(weight * PROTEIN_G_PER_KG[goal])
    fat_g = _round_half_up(Decimal(kcal) * FAT_KCAL_SHARES[goal] / FAT_KCAL_PER_G)
    left_kcal = kcal - protein_g * PROTEIN_KCAL_PER_G - fat_g * FAT_KCAL_PER_G
    carbs_g = max(0, _round_half_up(left_kcal / CARBS_KCAL_PER_G))
    return NutritionGoals(
        kcal=kcal,
        protein_g=protein_g,
        fat_g=fat_g,
        carbs_g=carbs_g,
    )


def _read_positive(value, name):
    try:
        number = Decimal(str(value))
    except ArithmeticError as error:
        raise CalculatorInputError(f"Вкажіть {name} числом.") from error
    if not number.is_finite() or number <= 0:
        raise CalculatorInputError(f"Вкажіть {name} більше нуля.")
    return number


def _round_half_up(value, step=Decimal("1")):
    return int((value / step).quantize(Decimal("1"), rounding=ROUND_HALF_UP) * step)
