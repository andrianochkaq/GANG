import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { WriteOff } from '../../api/fridgeItemsTypes';
import UndoToast from '../fridge/UndoToast';
import { useUndoWriteOff } from '../fridge/useWriteOff';
import CaloriesAddFoodSheet from './CaloriesAddFoodSheet';
import CaloriesDateSwitcher from './CaloriesDateSwitcher';
import CaloriesDiaryCard from './CaloriesDiaryCard';
import CaloriesMacroCard from './CaloriesMacroCard';
import CaloriesRingCard from './CaloriesRingCard';
import { getDefaultMeal, toDateKey } from './caloriesDate';
import { useFoodDay, useFoodSummary, useRemoveFood } from './useCalories';

// The backend keeps a write-off undoable for 10 seconds.
const WRITE_OFF_UNDO_MS = 10_000;

type WrittenOff = { record: WriteOff; fridgeId: string };

// The Calories tab (boards Calories3 and DCalories): the kcal ring, the
// protein, fat and carbohydrate bars and the diary of the day, with the date
// switcher by the title. The tab shows only when the tracker is on (AppShell).
export default function CaloriesPage() {
  const { t } = useTranslation();
  const [todayKey] = useState(() => toDateKey(new Date()));
  const [dateKey, setDateKey] = useState(todayKey);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const summaryQuery = useFoodSummary(dateKey);
  const dayQuery = useFoodDay(dateKey);
  const removeFood = useRemoveFood();
  const [writtenOff, setWrittenOff] = useState<WrittenOff | null>(null);
  const [undoError, setUndoError] = useState<string | null>(null);
  const undoWriteOff = useUndoWriteOff();
  const closeToast = useCallback(() => setWrittenOff(null), []);

  const summary = summaryQuery.data;
  const day = dayQuery.data;
  const hasLoadError = summaryQuery.isError || dayQuery.isError;

  function handleRetry() {
    void summaryQuery.refetch();
    void dayQuery.refetch();
  }

  return (
    <section className="fc-screen fc-caloriespage" aria-labelledby="calories-title">
      <header className="fc-caloriespage__head">
        <h1 id="calories-title" className="fc-screen__title">
          {t('calories.title')}
        </h1>
        <CaloriesDateSwitcher dateKey={dateKey} todayKey={todayKey} onChange={setDateKey} />
      </header>

      {hasLoadError && (
        <div className="fc-field">
          <p className="fc-field__error" role="alert">
            {t('calories.error.load')}
          </p>
          <button type="button" className="fc-btn fc-btn--tonal fc-btn--sm" onClick={handleRetry}>
            {t('calories.error.retry')}
          </button>
        </div>
      )}

      {!hasLoadError && (!summary || !day) && (
        <div className="fc-skeleton" role="status" aria-label={t('calories.loading')} />
      )}

      {summary && day && (
        <>
          <CaloriesRingCard summary={summary} />
          <CaloriesMacroCard summary={summary} />
          <CaloriesDiaryCard
            entries={day.entries}
            summary={summary}
            onRemove={(entryId) => removeFood.mutate(entryId)}
          />
        </>
      )}

      {removeFood.isError && (
        <p className="fc-field__error" role="alert">
          {t('calories.error.remove')}
        </p>
      )}

      <button
        type="button"
        className="fc-btn fc-btn--primary fc-btn--block"
        onClick={() => setIsSheetOpen(true)}
      >
        {t('calories.add.open')}
      </button>

      {isSheetOpen && (
        <CaloriesAddFoodSheet
          dateKey={dateKey}
          defaultMeal={getDefaultMeal(new Date())}
          onWrittenOff={(record, fridgeId) => {
            setUndoError(null);
            setWrittenOff({ record, fridgeId });
          }}
          onClose={() => setIsSheetOpen(false)}
        />
      )}

      {writtenOff && (
        <UndoToast
          message={t('writeOff.written', {
            name: writtenOff.record.lines[0]?.name ?? '',
          })}
          timeoutMs={WRITE_OFF_UNDO_MS}
          onClose={closeToast}
          onUndo={() => {
            const { record, fridgeId } = writtenOff;
            setWrittenOff(null);
            undoWriteOff.mutate(
              { fridgeId, writeOffId: record.id },
              { onError: () => setUndoError(t('writeOff.undoError')) },
            );
          }}
        />
      )}
      {undoError && (
        <div className="fc-toast" role="alert">
          <span className="fc-toast__text">{undoError}</span>
          <button type="button" className="fc-toast__action" onClick={() => setUndoError(null)}>
            {t('writeOff.ok')}
          </button>
        </div>
      )}
    </section>
  );
}
