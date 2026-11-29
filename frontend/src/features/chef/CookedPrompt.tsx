import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import { chefApi } from '../../api/chef';
import type { ChefRecipeView } from '../../api/chefTypes';
import { fridgeItemsApi } from '../../api/fridgeItems';
import type { WriteOff, WriteOffLineInput } from '../../api/fridgeItemsTypes';
import { useGenderedTranslation } from '../../i18n/useGenderedTranslation';
import { formatQuantity } from '../fridge/productFormat';
import { fridgeItemsKey } from '../fridge/useFridgeItems';
import { useWriteOff } from '../fridge/useWriteOff';
import { useModalFocus } from '../shopping/useModalFocus';
import { amountText } from './chefFormat';
import { allLines, parseAmount, toWriteOffRows } from './cookedFormat';

type Mode = 'all' | 'partial' | 'none';

type CookedPromptProps = {
  view: ChefRecipeView;
  // Set when the person already pressed "I cooked it".
  isCooked?: boolean;
  onWrittenOff: (record: WriteOff, fridgeId: string) => void;
  onClose: () => void;
};

type Picked = Record<string, { isChecked: boolean; amount: string }>;

// "Did you cook this?" (board Cooked3): yes or no, then whether to take the
// ingredients out of the fridge — all of them, some (each item and amount
// can be changed), or none.
export default function CookedPrompt({
  view,
  isCooked: givenAnswer,
  onWrittenOff,
  onClose,
}: CookedPromptProps) {
  const { t } = useTranslation();
  const tg = useGenderedTranslation();
  const dialogRef = useRef<HTMLFormElement>(null);
  const [isCooked, setIsCooked] = useState<boolean | null>(givenAnswer ?? null);
  const [mode, setMode] = useState<Mode>('all');
  const [picked, setPicked] = useState<Picked>({});
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const writeOff = useWriteOff();
  const items = useQuery({
    queryKey: fridgeItemsKey(view.fridge),
    queryFn: () => fridgeItemsApi.listItems(view.fridge),
  });
  const recipe = view.recipe;
  const rows = useMemo(
    () => (recipe && items.data ? toWriteOffRows(recipe, items.data) : []),
    [recipe, items.data],
  );
  const fromFridge = rows.filter((row) => row.item);
  const notFromFridge = rows.filter((row) => !row.item);

  useModalFocus(dialogRef, onClose);

  function rowState(key: string, amount: number | null) {
    return (
      picked[key] ?? {
        isChecked: amount !== null,
        amount: amount === null ? '' : formatQuantity(amount),
      }
    );
  }

  function partialLines(): WriteOffLineInput[] | null {
    const lines: WriteOffLineInput[] = [];
    for (const row of fromFridge) {
      const state = rowState(row.key, row.amount);
      if (!state.isChecked || !row.item) continue;
      const amount = parseAmount(state.amount);
      if (amount === null || amount > row.item.quantity) return null;
      lines.push({ item: row.item.id, amount });
    }
    return lines;
  }

  const lines =
    isCooked !== true || mode === 'none' ? [] : mode === 'all' ? allLines(rows) : partialLines();

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isCooked === null || lines === null) return;
    setIsSaving(true);
    setError(null);
    try {
      await chefApi.answerRecipeView(view.id, isCooked).catch((failure: unknown) => {
        // Already answered (from another tab): the write-off still goes on.
        if ((failure as { code?: string }).code !== 'recipe_already_answered') throw failure;
      });
      if (lines.length > 0) {
        const record = await writeOff.mutateAsync({
          fridgeId: view.fridge,
          lines,
          reason: 'recipe',
        });
        onWrittenOff(record, view.fridge);
      }
      onClose();
    } catch (failure) {
      const message = getAuthErrorMessageKey(failure);
      setError(t(message.key, { detail: message.detail }));
      setIsSaving(false);
    }
  }

  const submitLabel =
    isCooked !== true || !lines || lines.length === 0
      ? t('cooked.done')
      : t('cooked.writeOff', { count: lines.length });

  return (
    <div className="fc-modal">
      <div className="fc-modal__scrim" aria-hidden="true" onClick={onClose} />
      <form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cooked-title"
        aria-describedby="cooked-recipe"
        className="fc-modal__sheet fc-cooked"
        onSubmit={handleSubmit}
      >
        <span className="fc-modal__handle" aria-hidden="true" />
        <div className="fc-cooked__head">
          <span id="cooked-recipe" className="fc-cooked__recipe">
            {view.title}
          </span>
          <h2 id="cooked-title" className="fc-cooked__title">
            {tg('cooked.question')}
          </h2>
        </div>

        <fieldset className="fc-choice fc-choice--2">
          <legend className="fc-sr">{tg('cooked.question')}</legend>
          {[true, false].map((answer) => (
            <label key={String(answer)} className="fc-choice__option">
              <input
                type="radio"
                name="is-cooked"
                className="fc-sr"
                checked={isCooked === answer}
                onChange={() => setIsCooked(answer)}
              />
              {t(answer ? 'cooked.yes' : 'cooked.no')}
            </label>
          ))}
        </fieldset>

        {isCooked && (
          <>
            <fieldset className="fc-cooked__section">
              <legend className="fc-cooked__label">{t('cooked.writeOffQuestion')}</legend>
              <div className="fc-seg fc-seg--radios">
                {(['all', 'partial', 'none'] as const).map((option) => (
                  <label key={option}>
                    <input
                      type="radio"
                      name="write-off"
                      className="fc-sr"
                      checked={mode === option}
                      onChange={() => setMode(option)}
                    />
                    {t(`cooked.mode.${option}`)}
                  </label>
                ))}
              </div>
            </fieldset>

            {mode !== 'none' && items.isPending && (
              <p className="fc-modal__text">{t('fridge.loading')}</p>
            )}
            {mode !== 'none' && items.isSuccess && (
              <ul className="fc-cooked__items" aria-label={t('cooked.itemsLabel')}>
                {fromFridge.map((row) => {
                  const item = row.item as NonNullable<typeof row.item>;
                  const state = rowState(row.key, row.amount);
                  const unit = t(`fridge.units.${item.unit}`);
                  if (mode === 'all') {
                    return (
                      <li key={row.key} className="fc-cooked__item">
                        <span className="fc-cooked__name">{row.ingredient.name}</span>
                        <span className="fc-cooked__amount">
                          {row.amount === null
                            ? t('cooked.noAmount')
                            : `${formatQuantity(row.amount)} ${unit}`}
                        </span>
                      </li>
                    );
                  }
                  const amount = parseAmount(state.amount);
                  const isWrong = state.isChecked && (amount === null || amount > item.quantity);
                  return (
                    <li key={row.key} className="fc-cooked__item">
                      <label className="fc-cooked__name">
                        <input
                          type="checkbox"
                          className="fc-check"
                          checked={state.isChecked}
                          onChange={(event) =>
                            setPicked({
                              ...picked,
                              [row.key]: { ...state, isChecked: event.target.checked },
                            })
                          }
                        />
                        {row.ingredient.name}
                      </label>
                      <span className="fc-cooked__field">
                        <input
                          className="fc-input fc-cooked__input"
                          inputMode="decimal"
                          aria-label={t('cooked.amountLabel', { name: row.ingredient.name, unit })}
                          aria-invalid={isWrong || undefined}
                          disabled={!state.isChecked}
                          value={state.amount}
                          onChange={(event) =>
                            setPicked({
                              ...picked,
                              [row.key]: { ...state, amount: event.target.value },
                            })
                          }
                        />
                        <span className="fc-cooked__unit">{unit}</span>
                      </span>
                      {isWrong && (
                        <span className="fc-field__error fc-cooked__error">
                          {t('cooked.amountError', {
                            max: `${formatQuantity(item.quantity)} ${unit}`,
                          })}
                        </span>
                      )}
                    </li>
                  );
                })}
                {notFromFridge.length > 0 && (
                  <li className="fc-cooked__item fc-cooked__item--muted">
                    <span className="fc-cooked__name">
                      {notFromFridge
                        .map((row) => {
                          const amount = amountText(row.ingredient);
                          return amount ? `${row.ingredient.name} ${amount}` : row.ingredient.name;
                        })
                        .join(', ')}
                    </span>
                    <span className="fc-cooked__amount">{t('cooked.notFromFridge')}</span>
                  </li>
                )}
              </ul>
            )}
          </>
        )}

        {error && (
          <p className="fc-field__error" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="fc-btn fc-btn--primary fc-btn--block"
          disabled={
            isCooked === null || lines === null || isSaving || (isCooked && items.isPending)
          }
        >
          {submitLabel}
        </button>
      </form>
    </div>
  );
}
