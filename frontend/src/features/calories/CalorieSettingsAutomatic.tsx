import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import BaseSegmentedControl from '../../components/ui/BaseSegmentedControl';
import BaseTextField from '../../components/ui/BaseTextField';
import { APP_PATHS } from '../../routes/paths';
import type { BodySex, WeightGoal } from './calorieGoals';
import { ACTIVITY_LEVELS, WEIGHT_GOALS, isActivityLevel } from './calorieGoals';
import type { CalorieSettingsFormState } from './calorieSettingsForm';
import {
  HEIGHT_RANGE,
  WEIGHT_RANGE,
  parseBirthYear,
  parseWeight,
  parseWholeNumber,
} from './calorieSettingsForm';
import { formatNumber } from './caloriesFormat';

type CalorieSettingsAutomaticProps = {
  state: CalorieSettingsFormState;
  sex: BodySex | null;
  currentYear: number;
  onChange: (changes: Partial<CalorieSettingsFormState>) => void;
};

// Automatic mode: the body measurements, the activity and the goal the
// calories are worked out from. The result is shown in the preview card.
export default function CalorieSettingsAutomatic({
  state,
  sex,
  currentYear,
  onChange,
}: CalorieSettingsAutomaticProps) {
  const { t } = useTranslation();
  const goalOptions = WEIGHT_GOALS.map((goal) => ({
    value: goal,
    label: t(`calorieSettings.goal.${goal}`),
  }));
  const weightError =
    state.weight !== '' && parseWeight(state.weight) === null
      ? t('calorieSettings.error.weight', {
          min: formatNumber(WEIGHT_RANGE.min),
          max: formatNumber(WEIGHT_RANGE.max),
        })
      : null;
  const heightError =
    state.height !== '' && parseWholeNumber(state.height, HEIGHT_RANGE) === null
      ? t('calorieSettings.error.height', {
          min: formatNumber(HEIGHT_RANGE.min),
          max: formatNumber(HEIGHT_RANGE.max),
        })
      : null;
  const birthYearError =
    state.birthYear !== '' && parseBirthYear(state.birthYear, currentYear) === null
      ? t('calorieSettings.error.birthYear', { min: '1900', max: String(currentYear - 1) })
      : null;

  return (
    <section className="fc-card" aria-labelledby="calorie-settings-body-title">
      <h2 id="calorie-settings-body-title" className="fc-card__title">
        {t('calorieSettings.body.title')}
      </h2>
      {sex === null ? (
        <div className="fc-banner fc-banner--warning" role="note">
          <span>
            {t('calorieSettings.body.needSex')}{' '}
            <Link to={APP_PATHS.profileEdit} className="fc-field__link">
              {t('calorieSettings.body.needSexLink')}
            </Link>
          </span>
        </div>
      ) : null}
      <BaseTextField
        id="calorie-settings-weight"
        label={t('calorieSettings.body.weight')}
        value={state.weight}
        inputMode="decimal"
        placeholder={t('calorieSettings.body.weightPlaceholder')}
        errorText={weightError}
        onChange={(weight) => onChange({ weight })}
      />
      <BaseTextField
        id="calorie-settings-height"
        label={t('calorieSettings.body.height')}
        value={state.height}
        inputMode="numeric"
        placeholder={t('calorieSettings.body.heightPlaceholder')}
        errorText={heightError}
        onChange={(height) => onChange({ height })}
      />
      <BaseTextField
        id="calorie-settings-birth-year"
        label={t('calorieSettings.body.birthYear')}
        value={state.birthYear}
        inputMode="numeric"
        placeholder={t('calorieSettings.body.birthYearPlaceholder')}
        errorText={birthYearError}
        onChange={(birthYear) => onChange({ birthYear })}
      />
      <div className="fc-field">
        <label htmlFor="calorie-settings-activity" className="fc-field__label">
          {t('calorieSettings.body.activity')}
        </label>
        <select
          id="calorie-settings-activity"
          className="fc-input fc-input--md"
          value={state.activityLevel ?? ''}
          onChange={(event) =>
            onChange({
              activityLevel: isActivityLevel(event.target.value) ? event.target.value : null,
            })
          }
        >
          <option value="">{t('calorieSettings.body.activityPlaceholder')}</option>
          {ACTIVITY_LEVELS.map((level) => (
            <option key={level} value={level}>
              {t(`calorieSettings.activity.${level}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="fc-field">
        <span className="fc-field__label">{t('calorieSettings.body.goal')}</span>
        <BaseSegmentedControl<WeightGoal>
          label={t('calorieSettings.body.goal')}
          options={goalOptions}
          value={state.goal}
          onSelect={(goal) => onChange({ goal })}
        />
      </div>
    </section>
  );
}
