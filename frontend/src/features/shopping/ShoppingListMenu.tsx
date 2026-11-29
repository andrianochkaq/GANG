import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useModalFocus } from './useModalFocus';

type ShoppingListMenuProps = {
  listName: string;
  onRename: () => void;
  onDelete: () => void;
  onClose: () => void;
};

// The «⋯» of the list header: what can be done with the list itself. A
// bottom sheet on phones, a centred dialog from 1024 px.
export default function ShoppingListMenu({
  listName,
  onRename,
  onDelete,
  onClose,
}: ShoppingListMenuProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useModalFocus(dialogRef, onClose);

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
          {listName}
        </h2>
        <div className="fc-shopping__form">
          <button type="button" className="fc-btn fc-btn--tonal fc-btn--block" onClick={onRename}>
            {t('shopping.menu.rename')}
          </button>
          <button type="button" className="fc-btn fc-btn--danger fc-btn--block" onClick={onDelete}>
            {t('shopping.menu.delete')}
          </button>
          <button type="button" className="fc-btn fc-btn--neutral fc-btn--block" onClick={onClose}>
            {t('shopping.menu.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
