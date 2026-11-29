import { useTranslation } from 'react-i18next';

import type { WaterGoalMode, WaterSettings, WaterSettingsPatch } from '../../api/waterTypes';
import BaseSegmentedControl from '../../components/ui/BaseSegmentedControl';
import BaseStepper from '../../components/ui/BaseStepper';
import BaseSwitch from '../../components/ui/BaseSwitch';
import { formatLiters, formatWeight } from './waterFormat';
import {
  DEFAULT_WEIGHT_KG,
  GOAL_STEP_ML,
  MAX_GOAL_ML,
  MAX_WEIGHT_KG,
  MIN_GOAL_ML,
  MIN_WEIGHT_KG,
  clampNumber,
  estimateGoalMl,
} from './waterStatus';

const WEIGHT_STEP_KG = 1;

type WaterSettingsCardProps = {
  settings: WaterSettings;
  onChange: (patch: WaterSettingsPatch) => void;
};

// The settings card of the Water board: the header switch, the goal mode
// (by hand / by weight) and the goal or the weight. Every change saves at once.
export default function WaterSettingsCard({ settings, onChange }: WaterSettingsCardProps) {
  const { t } = useTranslation();
  const isAutomatic = settings.mode === 'automatic';

  function handleGoalStep(stepMl: number) {
    onChange({ goalMl: clampNumber(settings.goalMl + stepMl, MIN_GOAL_ML, MAX_GOAL_ML) });
  }

  function handleWeightStep(stepKg: number) {
    const weightKg = clampNumber(
      (settings.weightKg ?? DEFAULT_WEIGHT_KG) + stepKg,
      MIN_WEIGHT_KG,
      MAX_WEIGHT_KG,
    );
    onChange({ weightKg });
  }

  return (
    <section className="fc-card fc-card--desktop" aria-labelledby="water-settings-title">
      <h2 id="water-settings-title" className="fc-card__title">
        {t('water.settings.title')}
      </h2>

      <div className="fc-listrow">
        <span className="fc-listrow__main">
          <span className="fc-listrow__title">{t('water.settings.showInHeader')}</span>
          <span className="fc-listrow__meta">{t('water.settings.showInHeaderMeta')}</span>
        </span>
        <BaseSwitch
          isChecked={settings.hasInHeader}
          label={t('water.settings.showInHeader')}
          onToggle={(hasInHeader) => onChange({ hasInHeader })}
        />
      </div>

      <div className="fc-field">
        <span className="fc-field__label">{t('water.settings.goalMode')}</span>
        <BaseSegmentedControl<WaterGoalMode>
          label={t('water.settings.goalMode')}
          value={settings.mode}
          options={[
            { value: 'manual', label: t('water.settings.modeManual') },
            { value: 'automatic', label: t('water.settings.modeAutomatic') },
          ]}
          onSelect={(mode) => onChange({ mode })}
        />
      </div>

      {isAutomatic ? (
        <div className="fc-field">
          <span className="fc-field__label">{t('water.settings.weight')}</span>
          <BaseStepper
            valueText={
              settings.weightKg === null
                ? t('water.settings.weightUnset')
                : t('water.settings.weightValue', { value: formatWeight(settings.weightKg) })
            }
            decreaseLabel={t('water.settings.weightDecrease')}
            increaseLabel={t('water.settings.weightIncrease')}
            isDecreaseDisabled={settings.weightKg !== null && settings.weightKg <= MIN_WEIGHT_KG}
            isIncreaseDisabled={settings.weightKg !== null && settings.weightKg >= MAX_WEIGHT_KG}
            onDecrease={() => handleWeightStep(-WEIGHT_STEP_KG)}
            onIncrease={() => handleWeightStep(WEIGHT_STEP_KG)}
          />
          <span className="fc-field__hint">
            {settings.weightKg === null
              ? t('water.settings.weightHint')
              : t('water.settings.estimate', {
                  amount: formatLiters(estimateGoalMl(settings.weightKg)),
                })}
          </span>
        </div>
      ) : (
        <div className="fc-field">
          <span className="fc-field__label">{t('water.settings.goal')}</span>
          <BaseStepper
            valueText={t('water.settings.goalValue', { amount: formatLiters(settings.goalMl) })}
            decreaseLabel={t('water.settings.goalDecrease')}
            increaseLabel={t('water.settings.goalIncrease')}
            isDecreaseDisabled={settings.goalMl <= MIN_GOAL_ML}
            isIncreaseDisabled={settings.goalMl >= MAX_GOAL_ML}
            onDecrease={() => handleGoalStep(-GOAL_STEP_ML)}
            onIncrease={() => handleGoalStep(GOAL_STEP_ML)}
          />
        </div>
      )}
    </section>
  );
}
