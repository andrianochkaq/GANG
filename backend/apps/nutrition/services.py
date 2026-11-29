"""Keeps the goals of a profile in step with its measurements."""

from apps.nutrition.calculators import (
    calculate_age,
    calculate_nutrition_goals,
    calculate_water_goal_ml,
)

AUTOMATIC_MODE = "automatic"
KNOWN_GENDERS = ("male", "female")


def apply_automatic_goals(profile, today=None):
    """Work out the goals that are in automatic mode; change nothing else.

    The water goal needs the weight. The calorie and macro goals also need
    the height, the year of birth, the activity level and the user's
    gender. When one of them is missing the goals stay as they were. A goal
    in manual mode is never touched, so changing the weight does not move
    it. The profile is changed in memory only; the caller saves it.
    """
    if profile.water_mode == AUTOMATIC_MODE and profile.weight_kg is not None:
        profile.water_goal_ml = calculate_water_goal_ml(profile.weight_kg)
    if profile.calories_mode == AUTOMATIC_MODE and _has_nutrition_inputs(profile):
        goals = calculate_nutrition_goals(
            profile.weight_kg,
            profile.height_cm,
            calculate_age(profile.birth_year, today),
            profile.user.gender,
            profile.activity_level,
            profile.goal,
        )
        profile.kcal_goal = goals.kcal
        profile.protein_goal_g = goals.protein_g
        profile.fat_goal_g = goals.fat_g
        profile.carbs_goal_g = goals.carbs_g


def _has_nutrition_inputs(profile):
    measurements = (
        profile.weight_kg,
        profile.height_cm,
        profile.birth_year,
        profile.activity_level,
    )
    return None not in measurements and profile.user.gender in KNOWN_GENDERS
