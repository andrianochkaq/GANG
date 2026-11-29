import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { LIST_NAME_MAX_LENGTH } from '../../api/shoppingListsTypes';
import { useModalFocus } from './useModalFocus';

type RenameShoppingListDialogProps = {
  currentName: string;
  isSaving: boolean;
  errorMessage: string | null;
  onSubmit: (name: string) => void;
  onClose: () => void;
};

// A new name for the list: one field and one primary button.
export default function RenameShoppingListDialog({
  currentName,
  isSaving,
  errorMessage,
  onSubmit,
  onClose,
}: RenameShoppingListDialogProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const nameId = useId();
  const [name, setName] = useState(currentName);

  useModalFocus(dialogRef, onClose, nameRef);

  const trimmedName = name.trim();
  const canSubmit = trimmedName.length > 0 && !isSaving;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (canSubmit) {
      onSubmit(trimmedName);
    }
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
          {t('shopping.rename.title')}
        </h2>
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
          <button
            type="submit"
            className="fc-btn fc-btn--primary fc-btn--block"
            disabled={!canSubmit}
          >
            {t('shopping.rename.submit')}
          </button>
        </form>
      </div>
    </div>
  );
}
