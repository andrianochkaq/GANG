import { useTranslation } from 'react-i18next';

import { useCalorieSettings } from '../profile/useCalorieSettings';
import CalorieSettingsForm from './CalorieSettingsForm';

// Board CalSettings3 (mobile sub-screen; desktop uses the same column): the
// goal mode (manual or by weight and goal), the measurements and the goals, with
// the calculated kcal and macros shown before saving. One accent action: save.
export default function CalorieSettings() {
  const { t } = useTranslation();
  const settingsQuery = useCalorieSettings();

  if (settingsQuery.isError) {
    return (
      <section className="fc-screen" aria-labelledby="calorie-settings-error-title">
        <h1 id="calorie-settings-error-title" className="fc-header__title">
          {t('calorieSettings.title')}
        </h1>
        <p className="fc-field__error" role="alert">
          {t('calorieSettings.loadError')}
        </p>
        <button
          type="button"
          className="fc-btn fc-btn--tonal fc-btn--sm"
          onClick={() => void settingsQuery.refetch()}
        >
          {t('calorieSettings.retry')}
        </button>
      </section>
    );
  }

  if (!settingsQuery.data) {
    return (
      <section className="fc-screen" aria-busy="true">
        <div className="fc-skeleton" role="status" aria-label={t('calorieSettings.loading')} />
      </section>
    );
  }

  return <CalorieSettingsForm settings={settingsQuery.data} />;
}
