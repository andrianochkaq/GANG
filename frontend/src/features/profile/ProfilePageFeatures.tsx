import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { CalorieGoalMode } from '../../api/calorieSettingsTypes';
import BaseSegmentedControl from '../../components/ui/BaseSegmentedControl';
import BaseSwitch from '../../components/ui/BaseSwitch';
import { APP_PATHS } from '../../routes/paths';
import type { ThemeId } from '../../theme/themes';
import { useUpdateWaterSettings, useWaterSettings } from '../water/useWater';
import { useCalorieSettings, useUpdateCalorieSettings } from './useCalorieSettings';
import ProfilePageColor from './ProfilePageColor';

type ProfilePageFeaturesProps = {
  savedThemeId: ThemeId;
  onError: () => void;
};

// The features section: the water switch, the calorie switch with its goal mode and the
// app colour. Every change saves at once, with no Save button.
export default function ProfilePageFeatures({ savedThemeId, onError }: ProfilePageFeaturesProps) {
  const { t } = useTranslation();
  const waterQuery = useWaterSettings();
  const calorieQuery = useCalorieSettings();
  const updateWater = useUpdateWaterSettings();
  const updateCalories = useUpdateCalorieSettings();
  const water = waterQuery.data;
  const calories = calorieQuery.data;

  const goalModeOptions: Array<{ value: CalorieGoalMode; label: string }> = [
    { value: 'manual', label: t('profile.features.goalManual') },
    { value: 'automatic', label: t('profile.features.goalAutomatic') },
  ];

  return (
    <section className="fc-card" aria-labelledby="profile-features-title">
      <div className="fc-card__head">
        <h2 id="profile-features-title" className="fc-card__title">
          {t('profile.features.title')}
        </h2>
      </div>
      <p className="fc-listrow__meta">{t('profile.features.subtitle')}</p>

      {water ? (
        <div className="fc-listrow">
          <span className="fc-listrow__main">
            <span className="fc-listrow__title">{t('profile.features.water')}</span>
            {water.isEnabled ? (
              <Link to={APP_PATHS.water} className="fc-listrow__meta">
                {t('profile.features.waterOn')}
              </Link>
            ) : (
              <span className="fc-listrow__meta">{t('profile.features.waterOff')}</span>
            )}
          </span>
          <BaseSwitch
            isChecked={water.isEnabled}
            label={t('profile.features.water')}
            onToggle={(isEnabled) => updateWater.mutate({ isEnabled }, { onError })}
          />
        </div>
      ) : null}

      {calories ? (
        <>
          <div className="fc-listrow">
            <span className="fc-listrow__main">
              <span className="fc-listrow__title">{t('profile.features.calories')}</span>
              <span className="fc-listrow__meta">
                {calories.isEnabled
                  ? t('profile.features.caloriesOn')
                  : t('profile.features.caloriesOff')}
              </span>
            </span>
            <BaseSwitch
              isChecked={calories.isEnabled}
              label={t('profile.features.calories')}
              onToggle={(isEnabled) => updateCalories.mutate({ isEnabled }, { onError })}
            />
          </div>
          {calories.isEnabled ? (
            <>
              <BaseSegmentedControl
                label={t('profile.features.goalMode')}
                options={goalModeOptions}
                value={calories.mode}
                onSelect={(mode) => updateCalories.mutate({ mode }, { onError })}
              />
              <Link to={APP_PATHS.calorieSettings} className="fc-listrow">
                <span className="fc-listrow__main">
                  <span className="fc-listrow__title">{t('profile.features.calorieSettings')}</span>
                  <span className="fc-listrow__meta">
                    {t('profile.features.calorieSettingsMeta')}
                  </span>
                </span>
              </Link>
            </>
          ) : null}
        </>
      ) : null}

      <ProfilePageColor savedThemeId={savedThemeId} onError={onError} />
    </section>
  );
}
