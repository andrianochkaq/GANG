import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

// How long Undo stays offered.
export const UNDO_TIMEOUT_MS = 8000;

type UndoToastProps = {
  message: string;
  onUndo: () => void;
  onClose: () => void;
};

// The note after a removal, with Undo. It goes away by itself; a
// screen reader hears it once (role="status").
export default function UndoToast({ message, onUndo, onClose }: UndoToastProps) {
  const { t } = useTranslation();

  useEffect(() => {
    const timer = window.setTimeout(onClose, UNDO_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [message, onClose]);

  return (
    <div className="fc-toast" role="status">
      <span className="fc-toast__text">{message}</span>
      <button type="button" className="fc-toast__action" onClick={onUndo}>
        {t('fridge.undo')}
      </button>
    </div>
  );
}
