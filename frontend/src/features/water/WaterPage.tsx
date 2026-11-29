import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import NavIcon from '../../components/layout/NavIcon';
import { APP_PATHS } from '../../routes/paths';
import WaterLogCard from './WaterLogCard';
import WaterSettingsCard from './WaterSettingsCard';
import WaterTotalCard from './WaterTotalCard';
import {
  useAddWater,
  useRemoveWater,
  useUpdateWaterSettings,
  useWaterSettings,
  useWaterStatus,
} from './useWater';

// The Water sub-screen (board Water; desktop in the content column): today's
// total against the goal, quick buttons, the settings and the log.
export default function WaterPage() {
  const { t } = useTranslation();
  const settingsQuery = useWaterSettings();
  const settings = settingsQuery.data;
  const statusQuery = useWaterStatus(settings?.isEnabled ?? false);
  const addWater = useAddWater();
  const removeWater = useRemoveWater();
  const updateSettings = useUpdateWaterSettings();

  const status = statusQuery.data;
  const hasLoadError = settingsQuery.isError || (settings?.isEnabled && statusQuery.isError);

  function handleRetry() {
    void settingsQuery.refetch();
    void statusQuery.refetch();
  }

  return (
    <section className="fc-screen fc-waterpage" aria-labelledby="water-title">
      <header className="fc-waterpage__head">
        <Link to={APP_PATHS.home} className="fc-iconbtn" aria-label={t('water.back')}>
          <NavIcon name="back" />
        </Link>
        <div className="fc-waterpage__titles">
          <h1 id="water-title" className="fc-screen__title">
            {t('water.title')}
          </h1>
          <p className="fc-field__hint">{t('water.subtitle')}</p>
        </div>
      </header>

      {hasLoadError && (
        <div className="fc-field">
          <p className="fc-field__error" role="alert">
            {t('water.error.load')}
          </p>
          <button type="button" className="fc-btn fc-btn--tonal fc-btn--sm" onClick={handleRetry}>
            {t('water.error.retry')}
          </button>
        </div>
      )}

      {!hasLoadError && !settings && (
        <div className="fc-skeleton" role="status" aria-label={t('water.loading')} />
      )}

      {settings && !settings.isEnabled && (
        <div className="fc-card fc-card--desktop">
          <p className="fc-screen__text">{t('water.disabled.text')}</p>
          <button
            type="button"
            className="fc-btn fc-btn--primary fc-btn--block"
            onClick={() => updateSettings.mutate({ isEnabled: true })}
          >
            {t('water.disabled.action')}
          </button>
        </div>
      )}

      {settings?.isEnabled && !status && !hasLoadError && (
        <div className="fc-skeleton" role="status" aria-label={t('water.loading')} />
      )}

      {settings?.isEnabled && status && (
        <>
          <WaterTotalCard status={status} onAdd={(amountMl) => addWater.mutate(amountMl)} />
          <WaterSettingsCard
            settings={settings}
            onChange={(patch) => updateSettings.mutate(patch)}
          />
          <WaterLogCard entries={status.entries} onRemove={(id) => removeWater.mutate(id)} />
        </>
      )}

      {(addWater.isError || updateSettings.isError || removeWater.isError) && (
        <p className="fc-field__error" role="alert">
          {t('water.error.save')}
        </p>
      )}
    </section>
  );
}
