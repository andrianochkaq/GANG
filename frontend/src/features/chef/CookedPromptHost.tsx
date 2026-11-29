import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { chefApi } from '../../api/chef';
import type { WriteOff } from '../../api/fridgeItemsTypes';
import UndoToast from '../fridge/UndoToast';
import { useUndoWriteOff } from '../fridge/useWriteOff';
import { useProfile } from '../onboarding/useProfile';
import CookedPrompt from './CookedPrompt';
import { useCookedPromptStore } from './cookedPromptStore';

// The backend keeps a write-off undoable for 10 seconds.
const WRITE_OFF_UNDO_MS = 10_000;

type Done = { record: WriteOff; fridgeId: string };

// Shows "Did you cook this?" over any screen: once per session for the
// recipes opened in the last 24 hours, and whenever "I cooked it" is
// pressed. After a write-off it offers Undo for 10 seconds.
export default function CookedPromptHost() {
  const { t } = useTranslation();
  const userId = useProfile().data?.id ?? 'me';
  const askedFor = useCookedPromptStore((state) => state.askedFor);
  const askPending = useCookedPromptStore((state) => state.askPending);
  const current = useCookedPromptStore((state) => state.queue[0]);
  const done = useCookedPromptStore((state) => state.done);
  const [writtenOff, setWrittenOff] = useState<Done | null>(null);
  const [undoError, setUndoError] = useState<string | null>(null);
  const undo = useUndoWriteOff();

  useEffect(() => {
    if (askedFor === userId) return;
    let isActive = true;
    chefApi
      .listPendingRecipeViews()
      .then((views) => {
        if (isActive) askPending(userId, views);
      })
      .catch(() => undefined);
    return () => {
      isActive = false;
    };
  }, [askedFor, userId, askPending]);

  const closeToast = useCallback(() => setWrittenOff(null), []);

  return (
    <>
      {current && (
        <CookedPrompt
          key={current.view.id}
          view={current.view}
          isCooked={current.isCooked}
          onClose={done}
          onWrittenOff={(record, fridgeId) => {
            setUndoError(null);
            setWrittenOff({ record, fridgeId });
          }}
        />
      )}
      {writtenOff && (
        <UndoToast
          message={t('cooked.writtenOff', { count: writtenOff.record.lines.length })}
          timeoutMs={WRITE_OFF_UNDO_MS}
          onClose={closeToast}
          onUndo={() => {
            const { record, fridgeId } = writtenOff;
            setWrittenOff(null);
            undo.mutate(
              { fridgeId, writeOffId: record.id },
              { onError: () => setUndoError(t('cooked.undoError')) },
            );
          }}
        />
      )}
      {undoError && (
        <div className="fc-toast" role="alert">
          <span className="fc-toast__text">{undoError}</span>
          <button type="button" className="fc-toast__action" onClick={() => setUndoError(null)}>
            {t('cooked.ok')}
          </button>
        </div>
      )}
    </>
  );
}
