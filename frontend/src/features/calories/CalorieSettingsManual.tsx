import { useTranslation } from 'react-i18next';

import BaseTextField from '../../components/ui/BaseTextField';
import type { CalorieSettingsFormState } from './calorieSettingsForm';
import { KCAL_RANGE, MACRO_RANGE, parseWholeNumber } from './calorieSettingsForm';
import { formatNumber } from './caloriesFormat';

type CalorieSettingsManualProps = {
  state: CalorieSettingsFormState;
  onChange: (changes: Partial<CalorieSettingsFormState>) => void;
};

// Manual mode: the four daily goals typed in. They are kept apart from the
// measurements, so changing the weight never moves them.
export default function CalorieSettingsManual({ state, onChange }: CalorieSettingsManualProps) {
  const { t } = useTranslation();
  const kcalError =
    state.manualKcal !== '' && parseWholeNumber(state.manualKcal, KCAL_RANGE) === null
      ? t('calorieSettings.error.kcal', {
          min: formatNumber(KCAL_RANGE.min),
          max: formatNumber(KCAL_RANGE.max),
        })
      : null;
  const macroError = t('calorieSettings.error.macro', {
    min: formatNumber(MACRO_RANGE.min),
    max: formatNumber(MACRO_RANGE.max),
  });
  function hasInvalidMacro(text: string): boolean {
    return text !== '' && parseWholeNumber(text, MACRO_RANGE) === null;
  }
  const macros = [
    {
      key: 'protein',
      value: state.manualProtein,
      change: (manualProtein: string) => onChange({ manualProtein }),
    },
    {
      key: 'fat',
      value: state.manualFat,
      change: (manualFat: string) => onChange({ manualFat }),
    },
    {
      key: 'carbs',
      value: state.manualCarbs,
      change: (manualCarbs: string) => onChange({ manualCarbs }),
    },
  ];

  return (
    <section className="fc-card" aria-labelledby="calorie-settings-manual-title">
      <h2 id="calorie-settings-manual-title" className="fc-card__title">
        {t('calorieSettings.manual.title')}
      </h2>
      <BaseTextField
        id="calorie-settings-kcal"
        label={t('calorieSettings.manual.kcal')}
        value={state.manualKcal}
        inputMode="numeric"
        errorText={kcalError}
        onChange={(manualKcal) => onChange({ manualKcal })}
      />
      {macros.map(({ key, value, change }) => (
        <BaseTextField
          key={key}
          id={`calorie-settings-${key}`}
          label={t(`calorieSettings.manual.${key}`)}
          value={value}
          inputMode="numeric"
          errorText={hasInvalidMacro(value) ? macroError : null}
          onChange={change}
        />
      ))}
    </section>
  );
}
