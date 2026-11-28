import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

type ConfirmDialogProps = {
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
};

// A question before something that cannot simply be redone: a bottom sheet
// on phones, a centred dialog from 1024 px (BottomSheet.md). Esc or a tap on
// the dimmed area cancels; focus starts on Cancel and goes back after.
export default function ConfirmDialog({
  title,
  text,
  confirmLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { t } = useTranslation();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancelRef.current();
      } else if (event.key === 'Tab') {
        // Two buttons: Tab moves between them and never leaves.
        event.preventDefault();
        const next =
          document.activeElement === cancelRef.current ? confirmRef.current : cancelRef.current;
        next?.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (opener?.isConnected) {
        opener.focus();
      }
    };
  }, []);

  return (
    <div className="fc-modal">
      <div className="fc-modal__scrim" aria-hidden="true" onClick={onCancel} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-text"
        className="fc-modal__sheet"
      >
        <span className="fc-modal__handle" aria-hidden="true" />
        <h2 id="confirm-title" className="fc-modal__title">
          {title}
        </h2>
        <p id="confirm-text" className="fc-modal__text">
          {text}
        </p>
        <div className="fc-modal__actions">
          <button
            ref={cancelRef}
            type="button"
            className="fc-btn fc-btn--neutral"
            onClick={onCancel}
          >
            {t('fridge.cancel')}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className="fc-btn fc-btn--danger-solid"
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
