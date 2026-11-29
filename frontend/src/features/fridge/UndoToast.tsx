import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

// How long Undo stays offered.
export const UNDO_TIMEOUT_MS = 8000;

type UndoToastProps = {
  message: string;
  onUndo: () => void;
  onClose: () => void;
  // A write-off can be undone for 10 seconds (FC-505).
  timeoutMs?: number;
};

// The note after a removal, with Undo. It goes away by itself; a
// screen reader hears it once (role="status").
export default function UndoToast({
  message,
  onUndo,
  onClose,
  timeoutMs = UNDO_TIMEOUT_MS,
}: UndoToastProps) {
  const { t } = useTranslation();

  useEffect(() => {
    const timer = window.setTimeout(onClose, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [message, onClose, timeoutMs]);

  return (
    <div className="fc-toast" role="status">
      <span className="fc-toast__text">{message}</span>
      <button type="button" className="fc-toast__action" onClick={onUndo}>
        {t('fridge.undo')}
      </button>
    </div>
  );
}
