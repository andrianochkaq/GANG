import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { accountApi } from '../../api/account';
import type { Profile } from '../../api/profileTypes';
import AuthErrorMessage from '../auth/AuthErrorMessage';
import DangerZoneDeleteDialog from './DangerZoneDeleteDialog';
import { downloadJson } from './downloadJson';

// The name the backend gives the file too (EXPORT_FILE_NAME, FC-907).
export const EXPORT_FILE_NAME = 'freecook-data.json';

type DangerZoneProps = {
  profile: Profile;
};

// The bottom of the Profile (FC-910): download everything stored about the
// person as a JSON file, and delete the account for good. The rows follow
// the Profile3 list; the destructive one is red like the log out button.
export default function DangerZone({ profile }: DangerZoneProps) {
  const { t } = useTranslation();
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const exportData = useMutation({
    mutationFn: () => accountApi.exportData(),
    onSuccess: (data) => downloadJson(data, EXPORT_FILE_NAME),
  });

  function handleExport() {
    if (!exportData.isPending) {
      exportData.mutate();
    }
  }

  return (
    <>
      <div className="fc-list">
        <button
          type="button"
          className="fc-listrow"
          style={{ width: '100%', textAlign: 'left' }}
          aria-busy={exportData.isPending || undefined}
          onClick={handleExport}
        >
          <span className="fc-listrow__main">
            <span className="fc-listrow__title">{t('profile.danger.export')}</span>
            <span className="fc-listrow__meta">{t('profile.danger.exportMeta')}</span>
          </span>
        </button>
        <button
          type="button"
          className="fc-listrow"
          style={{ width: '100%', textAlign: 'left' }}
          onClick={() => setIsDeleteOpen(true)}
        >
          <span className="fc-listrow__main">
            <span className="fc-listrow__title" style={{ color: 'var(--danger)' }}>
              {t('profile.danger.delete')}
            </span>
            <span className="fc-listrow__meta">{t('profile.danger.deleteMeta')}</span>
          </span>
        </button>
      </div>
      <AuthErrorMessage error={exportData.error} />
      {isDeleteOpen && (
        <DangerZoneDeleteDialog profile={profile} onClose={() => setIsDeleteOpen(false)} />
      )}
    </>
  );
}
