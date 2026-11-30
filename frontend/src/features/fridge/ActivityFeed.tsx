import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { FridgeActivity } from '../../api/fridgeItemsTypes';
import NavIcon from '../../components/layout/NavIcon';
import { APP_PATHS, fridgeItemPath } from '../../routes/paths';
import { useCurrentFridge } from '../fridges/useFridges';
import { useProfile } from '../onboarding/useProfile';
import { actionText, whenText, whoText } from './activityFormat';
import { useFridgeActivity } from './useFridgeItems';

// Who changed what in the fridge: the last 50 changes, the newest first
// (FC-707). No board of its own: the rows follow the Profile3 list.
export default function ActivityFeed() {
  const { t } = useTranslation();
  const fridge = useCurrentFridge();
  const activityQuery = useFridgeActivity(fridge?.id);
  const meId = useProfile().data?.id;
  const entries = activityQuery.data ?? [];

  return (
    <section className="fc-subscreen" aria-labelledby="activity-title">
      <header className="fc-subscreen__head">
        <Link to={APP_PATHS.fridge} className="fc-iconbtn" aria-label={t('fridge.backToFridge')}>
          <NavIcon name="back" />
        </Link>
        <div className="fc-subscreen__heading">
          <h1 id="activity-title" className="fc-subscreen__title">
            {t('fridge.activity.title')}
          </h1>
          <p className="fc-subscreen__meta">{t('fridge.activity.subtitle')}</p>
        </div>
      </header>

      {(activityQuery.isPending || !fridge) && (
        <p className="fc-fridge__status">{t('fridge.activity.loading')}</p>
      )}
      {activityQuery.isError && (
        <p className="fc-fridge__status" role="alert">
          {t('fridge.activity.loadError')}
        </p>
      )}
      {activityQuery.isSuccess && entries.length === 0 && (
        <p className="fc-fridge__status">{t('fridge.activity.empty')}</p>
      )}
      {entries.length > 0 && (
        <ul className="fc-list fc-activity" aria-label={t('fridge.activity.listLabel')}>
          {entries.map((entry) => (
            <ActivityRow key={entry.id} entry={entry} meId={meId} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ActivityRow({ entry, meId }: { entry: FridgeActivity; meId: string | undefined }) {
  const { t, i18n } = useTranslation();
  const meta = t('fridge.activity.meta', {
    action: actionText(t, entry),
    who: whoText(t, entry.userId, entry.userName, meId),
  });
  const when = whenText(t, entry.at, i18n.language);
  const main = (
    <span className="fc-listrow__main">
      <span className="fc-listrow__title">{entry.itemName}</span>
      <span className="fc-listrow__meta">{meta}</span>
    </span>
  );

  return (
    <li className="fc-listrow">
      {/* An item still in the fridge opens its edit screen; a removed one has none. */}
      {entry.itemId ? (
        <Link to={fridgeItemPath(entry.itemId)} className="fc-activity__link">
          {main}
        </Link>
      ) : (
        main
      )}
      <time className="fc-activity__time" dateTime={entry.at}>
        {when}
      </time>
    </li>
  );
}
