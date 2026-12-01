import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { CalorieGoalMode, CalorieSettings } from '../../api/calorieSettingsTypes';
import BaseSegmentedControl from '../../components/ui/BaseSegmentedControl';
import { APP_PATHS } from '../../routes/paths';
import AuthIcon from '../auth/AuthIcon';
import { useUpdateCalorieSettings } from '../profile/useCalorieSettings';
import CalorieSettingsAutomatic from './CalorieSettingsAutomatic';
import CalorieSettingsManual from './CalorieSettingsManual';
import CalorieSettingsPreview from './CalorieSettingsPreview';
import type { CalorieSettingsFormState } from './calorieSettingsForm';
import { buildPatch, createFormState, getPreviewGoals } from './calorieSettingsForm';

const CALORIE_SETTINGS_FORM_ID = 'calorie-settings-form';
// Everything the Calories tab reads (the day's goals) starts with this key.
const CALORIES_QUERY_KEY = ['calories'] as const;

// The screen once the settings are loaded. The form is filled from them once;
// typing changes only this state, and nothing is saved until the one button.
export default function CalorieSettingsForm({ settings }: { settings: CalorieSettings }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const update = useUpdateCalorieSettings();
  const [currentYear] = useState(() => new Date().getFullYear());
  const [state, setState] = useState(() => createFormState(settings));
  const [isSaved, setIsSaved] = useState(false);

  const patch = buildPatch(state, settings.sex, currentYear);
  const previewGoals =
    state.mode === 'automatic' ? getPreviewGoals(state, settings.sex, currentYear) : null;
  const modeOptions: Array<{ value: CalorieGoalMode; label: string }> = [
    { value: 'manual', label: t('calorieSettings.mode.manual') },
    { value: 'automatic', label: t('calorieSettings.mode.automatic') },
  ];

  function handleChange(changes: Partial<CalorieSettingsFormState>) {
    setState((previous) => ({ ...previous, ...changes }));
    setIsSaved(false);
    update.reset();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (patch === null || update.isPending) {
      return;
    }
    update.mutate(patch, {
      onSuccess: () => {
        setIsSaved(true);
        void queryClient.invalidateQueries({ queryKey: CALORIES_QUERY_KEY });
      },
    });
  }

  return (
    <section className="fc-screen" aria-labelledby="calorie-settings-title">
      <header className="fc-header">
        <Link
          to={APP_PATHS.calories}
          className="fc-iconbtn fc-iconbtn--onbg"
          aria-label={t('calorieSettings.back')}
        >
          <AuthIcon name="back" />
        </Link>
        <div className="fc-header__text">
          <h1 id="calorie-settings-title" className="fc-header__title">
            {t('calorieSettings.title')}
          </h1>
        </div>
      </header>
      <form
        id={CALORIE_SETTINGS_FORM_ID}
        className="fc-stack"
        onSubmit={handleSubmit}
        aria-labelledby="calorie-settings-title"
        noValidate
      >
        <div className="fc-card">
          <BaseSegmentedControl
            label={t('calorieSettings.mode.label')}
            options={modeOptions}
            value={state.mode}
            onSelect={(mode) => handleChange({ mode })}
          />
        </div>
        {state.mode === 'manual' ? (
          <CalorieSettingsManual state={state} onChange={handleChange} />
        ) : (
          <>
            <CalorieSettingsAutomatic
              state={state}
              sex={settings.sex}
              currentYear={currentYear}
              onChange={handleChange}
            />
            <CalorieSettingsPreview goals={previewGoals} />
          </>
        )}
        {update.isError ? (
          <p className="fc-field__error" role="alert">
            {t('calorieSettings.error.save')}
          </p>
        ) : null}
        {isSaved ? (
          <p className="fc-field__hint" role="status">
            {t('calorieSettings.saved')}
          </p>
        ) : null}
      </form>
      <button
        type="submit"
        form={CALORIE_SETTINGS_FORM_ID}
        className="fc-btn fc-btn--primary fc-btn--block"
        disabled={patch === null || update.isPending}
      >
        {t('calorieSettings.save')}
      </button>
    </section>
  );
}
