import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import BaseSwitch from '../../components/ui/BaseSwitch';
import { APP_PATHS } from '../../routes/paths';
import {
  useDisableWebPush,
  useEnableWebPush,
  useNotificationSettings,
  useUpdateNotificationSettings,
} from './useNotificationSettings';
import { getPushPermission, isPushSupported, requestPushPermission } from './webPush';

// Two optional channels, in the Profile3 list style: browser notifications
// and Telegram. Each switch saves at once; the choice lives on the backend,
// so it is kept after a reload.
export default function ProfilePageNotifications() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const settings = useNotificationSettings().data;
  const updateSettings = useUpdateNotificationSettings();
  const enableWebPush = useEnableWebPush();
  const disableWebPush = useDisableWebPush();
  const [isPermissionDenied, setIsPermissionDenied] = useState(false);

  if (!settings) {
    return null;
  }

  const isSupported = isPushSupported();
  const isBlocked = isPermissionDenied || getPushPermission() === 'denied';
  const hasError = enableWebPush.isError || disableWebPush.isError || updateSettings.isError;

  async function handleWebPushToggle(isOn: boolean) {
    if (!isOn) {
      disableWebPush.mutate();
      return;
    }
    setIsPermissionDenied(false);
    // First call in the tap handler: Safari asks only for a direct tap.
    const permission = await requestPushPermission();
    if (permission === 'granted') {
      enableWebPush.mutate();
    } else {
      setIsPermissionDenied(true);
    }
  }

  function handleTelegramToggle(isOn: boolean) {
    if (isOn && !settings?.isTelegramAvailable) {
      navigate(APP_PATHS.profileTelegramLink);
      return;
    }
    updateSettings.mutate({ isTelegramEnabled: isOn });
  }

  function getWebPushMeta(): string {
    if (!isSupported) {
      return t('profile.notifications.browserUnsupported');
    }
    if (!settings?.isWebPushConfigured) {
      return t('profile.notifications.browserNotConfigured');
    }
    return settings.isWebPushEnabled && !isBlocked
      ? t('profile.notifications.on')
      : t('profile.notifications.off');
  }

  function getTelegramMeta(): string {
    if (!settings?.isTelegramAvailable) {
      return t('profile.notifications.telegramNotLinked');
    }
    return settings.isTelegramEnabled
      ? t('profile.notifications.on')
      : t('profile.notifications.off');
  }

  const canUseWebPush = isSupported && settings.isWebPushConfigured;

  return (
    <section className="fc-card" aria-labelledby="profile-notifications-title">
      <div className="fc-card__head">
        <h2 id="profile-notifications-title" className="fc-card__title">
          {t('profile.notifications.title')}
        </h2>
      </div>

      <div className="fc-listrow">
        <span className="fc-listrow__main">
          <span className="fc-listrow__title">{t('profile.notifications.browser')}</span>
          <span className="fc-listrow__meta">{getWebPushMeta()}</span>
        </span>
        {canUseWebPush ? (
          <BaseSwitch
            isChecked={settings.isWebPushEnabled && !isBlocked}
            label={t('profile.notifications.browser')}
            onToggle={(isOn) => void handleWebPushToggle(isOn)}
          />
        ) : null}
      </div>
      {isBlocked ? (
        <p className="fc-listrow__meta" role="status">
          {t('profile.notifications.browserDenied')}
        </p>
      ) : null}

      <div className="fc-listrow">
        <span className="fc-listrow__main">
          <span className="fc-listrow__title">{t('profile.notifications.telegram')}</span>
          <span className="fc-listrow__meta">{getTelegramMeta()}</span>
        </span>
        <BaseSwitch
          isChecked={settings.isTelegramEnabled && settings.isTelegramAvailable}
          label={t('profile.notifications.telegram')}
          onToggle={handleTelegramToggle}
        />
      </div>

      <p className="fc-listrow__meta">{t('profile.notifications.iphoneNote')}</p>
      {hasError ? (
        <p className="fc-field__error" role="alert">
          {t('profile.notifications.error')}
        </p>
      ) : null}
    </section>
  );
}
