import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type {
  NewShoppingList,
  ShoppingList,
  ShoppingListStart,
} from '../../api/shoppingListsTypes';
import { LIST_NAME_MAX_LENGTH, SHOPPING_LIST_STARTS } from '../../api/shoppingListsTypes';
import { copyCandidates } from './shoppingFormat';
import { useModalFocus } from './useModalFocus';

type NewShoppingListSheetProps = {
  lists: readonly ShoppingList[];
  isSaving: boolean;
  // A sentence from the backend or the network, shown under the name.
  errorMessage: string | null;
  onSubmit: (list: NewShoppingList) => void;
  onClose: () => void;
};

// The new list sheet (boards NewList, DNewList): a bottom sheet on phones, a
// centred dialog from 1024 px. The name, then the quick start: an empty
// list, the items that run out first, or a copy of a previous list.
export default function NewShoppingListSheet({
  lists,
  isSaving,
  errorMessage,
  onSubmit,
  onClose,
}: NewShoppingListSheetProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const nameId = useId();
  const startId = useId();
  const copyId = useId();
  const candidates = copyCandidates(lists, undefined);
  const [name, setName] = useState('');
  const [start, setStart] = useState<ShoppingListStart>('empty');
  const [copyFrom, setCopyFrom] = useState(candidates[0]?.id ?? '');

  useModalFocus(dialogRef, onClose, nameRef);

  const trimmedName = name.trim();
  const canSubmit = trimmedName.length > 0 && !isSaving && (start !== 'copy' || copyFrom !== '');

  function isStartAvailable(option: ShoppingListStart): boolean {
    return option !== 'copy' || candidates.length > 0;
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    onSubmit({
      name: trimmedName,
      start,
      copyFrom: start === 'copy' ? copyFrom : undefined,
    });
  }

  // Radio group: arrows move the choice, Tab leaves the group.
  function handleStartKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) {
      return;
    }
    event.preventDefault();
    const options = SHOPPING_LIST_STARTS.filter(isStartAvailable);
    const index = options.indexOf(start);
    const next = options[(index + step + options.length) % options.length];
    setStart(next);
    const buttons = event.currentTarget.parentElement?.querySelectorAll('button');
    buttons?.[SHOPPING_LIST_STARTS.indexOf(next)]?.focus();
  }

  return (
    <div className="fc-modal">
      <div className="fc-modal__scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="fc-modal__sheet"
      >
        <span className="fc-modal__handle" aria-hidden="true" />
        <h2 id={titleId} className="fc-modal__title">
          {t('shopping.new.title')}
        </h2>
        <p className="fc-modal__text">{t('shopping.new.text')}</p>
        <form className="fc-shopping__form" onSubmit={handleSubmit} noValidate>
          <div className="fc-field">
            <label className="fc-field__label" htmlFor={nameId}>
              {t('shopping.new.nameLabel')}
            </label>
            <input
              ref={nameRef}
              id={nameId}
              type="text"
              className="fc-input"
              maxLength={LIST_NAME_MAX_LENGTH}
              placeholder={t('shopping.new.namePlaceholder')}
              autoComplete="off"
              aria-invalid={errorMessage ? true : undefined}
              aria-describedby={errorMessage ? `${nameId}-error` : undefined}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            {errorMessage && (
              <span id={`${nameId}-error`} className="fc-field__error" role="alert">
                {errorMessage}
              </span>
            )}
          </div>

          <div className="fc-field">
            <span id={startId} className="fc-field__label">
              {t('shopping.new.startLabel')}
            </span>
            <div role="radiogroup" aria-labelledby={startId} className="fc-choice">
              {SHOPPING_LIST_STARTS.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={start === option}
                  tabIndex={start === option ? 0 : -1}
                  disabled={!isStartAvailable(option)}
                  onClick={() => setStart(option)}
                  onKeyDown={handleStartKeyDown}
                >
                  {t(`shopping.new.start.${option}`)}
                </button>
              ))}
            </div>
          </div>

          {start === 'copy' && (
            <div className="fc-field">
              <label className="fc-field__label" htmlFor={copyId}>
                {t('shopping.new.copyLabel')}
              </label>
              <select
                id={copyId}
                className="fc-input"
                value={copyFrom}
                onChange={(event) => setCopyFrom(event.target.value)}
              >
                {candidates.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="submit"
            className="fc-btn fc-btn--primary fc-btn--block"
            disabled={!canSubmit}
          >
            {t('shopping.new.submit')}
          </button>
        </form>
      </div>
    </div>
  );
}
