import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { FoodEntry, NewFoodEntry } from '../../api/caloriesTypes';
import CaloriesAddFoodSheet from './CaloriesAddFoodSheet';
import CaloriesDateSwitcher from './CaloriesDateSwitcher';
import CaloriesDiaryCard from './CaloriesDiaryCard';
import CaloriesMacroCard from './CaloriesMacroCard';
import CaloriesRingCard from './CaloriesRingCard';
import CaloriesUndoToast from './CaloriesUndoToast';
import { getTodayKey, toNewFoodEntry } from './caloriesFormat';
import './calories.css';
import { useAddFood, useCaloriesSettings, useFoodDay, useRemoveFood } from './useCalories';

// The Calories tab (boards Calories3 and DCalories): the kcal ring, the
// protein / fat / carbs bars and the diary of one day, with a date switcher
// by the title. The tab itself shows only when the tracker is on (AppShell).
export default function CaloriesPage() {
  const { t } = useTranslation();
  const [dateKey, setDateKey] = useState(getTodayKey);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [removed, setRemoved] = useState<FoodEntry | null>(null);
  const settings = useCaloriesSettings().data;
  const dayQuery = useFoodDay(dateKey, settings?.isEnabled ?? true);
  const addFood = useAddFood();
  const removeFood = useRemoveFood(dateKey);
  const closeToast = useCallback(() => setRemoved(null), []);

  const day = dayQuery.data;

  function handleAdd(entry: NewFoodEntry) {
    addFood.mutate(entry, { onSuccess: () => setIsAddOpen(false) });
  }

  function handleRemove(entry: FoodEntry) {
    removeFood.mutate(entry);
    setRemoved(entry);
  }

  function handleUndo() {
    const request = removed ? toNewFoodEntry(removed) : null;
    setRemoved(null);
    if (request) {
      addFood.mutate(request);
    }
  }

  return (
    <section className="fc-screen fc-calories" aria-labelledby="calories-title">
      <header className="fc-calories__head">
        <h1 id="calories-title" className="fc-screen__title">
          {t('shell.nav.calories')}
        </h1>
        <CaloriesDateSwitcher dateKey={dateKey} onChange={setDateKey} />
      </header>

      {dayQuery.isError && (
        <div className="fc-field">
          <p className="fc-field__error" role="alert">
            {t('calories.error.load')}
          </p>
          <button
            type="button"
            className="fc-btn fc-btn--tonal fc-btn--sm"
            onClick={() => void dayQuery.refetch()}
          >
            {t('calories.error.retry')}
          </button>
        </div>
      )}

      {!day && !dayQuery.isError && (
        <div className="fc-skeleton" role="status" aria-label={t('calories.loading')} />
      )}

      {day && (
        <>
          <CaloriesRingCard day={day} />
          <CaloriesMacroCard day={day} />
          <CaloriesDiaryCard
            day={day}
            isToday={dateKey === getTodayKey()}
            onAdd={() => setIsAddOpen(true)}
            onRemove={handleRemove}
          />
        </>
      )}

      {removeFood.isError && (
        <p className="fc-field__error" role="alert">
          {t('calories.error.save')}
        </p>
      )}

      {removed && (
        <CaloriesUndoToast name={removed.name} onUndo={handleUndo} onClose={closeToast} />
      )}

      {isAddOpen && (
        <CaloriesAddFoodSheet
          dateKey={dateKey}
          isSaving={addFood.isPending}
          hasError={addFood.isError}
          onAdd={handleAdd}
          onClose={() => setIsAddOpen(false)}
        />
      )}
    </section>
  );
}
