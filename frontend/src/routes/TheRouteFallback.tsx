import { useTranslation } from 'react-i18next';

// Shown while a screen's chunk downloads: soft blocks with card radii in the
// tab-root frame, so the page does not jump when the screen arrives.
export default function TheRouteFallback() {
  const { t } = useTranslation();
  return (
    <div className="fc-screen" aria-busy="true">
      <p className="fc-sr" role="status">
        {t('app.loading')}
      </p>
      <span className="fc-skeleton" />
      <span className="fc-skeleton fc-skeleton--row" />
      <span className="fc-skeleton fc-skeleton--row" />
      <span className="fc-skeleton fc-skeleton--row" />
    </div>
  );
}
