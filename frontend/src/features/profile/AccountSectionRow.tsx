import { useTranslation } from 'react-i18next';

import type { LoginMethod } from '../../api/accountTypes';

type AccountSectionRowProps = {
  method: LoginMethod;
  // The linked contact; null when the method is not added.
  value: string | null;
  isBusy: boolean;
  onAdd: (method: LoginMethod) => void;
  onRemove: (method: LoginMethod) => void;
};

// One way to sign in: its name, the contact (or "not added") and one button.
export default function AccountSectionRow({
  method,
  value,
  isBusy,
  onAdd,
  onRemove,
}: AccountSectionRowProps) {
  const { t } = useTranslation();
  const label = t(`profile.edit.account.method.${method}`);

  return (
    <div className="fc-listrow">
      <span className="fc-listrow__main">
        <span className="fc-listrow__title">{label}</span>
        <span className="fc-listrow__meta">{value ?? t('profile.edit.account.notAdded')}</span>
      </span>
      {value ? (
        <button
          type="button"
          className="fc-btn fc-btn--plain fc-btn--sm"
          aria-label={t('profile.edit.account.removeMethod', { method: label })}
          aria-busy={isBusy || undefined}
          onClick={() => onRemove(method)}
        >
          {t('profile.edit.account.remove')}
        </button>
      ) : (
        <button
          type="button"
          className="fc-btn fc-btn--tonal fc-btn--sm"
          aria-label={t('profile.edit.account.addMethod', { method: label })}
          onClick={() => onAdd(method)}
        >
          {t('profile.edit.account.add')}
        </button>
      )}
    </div>
  );
}
