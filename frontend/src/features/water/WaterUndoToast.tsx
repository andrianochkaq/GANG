import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

const UNDO_VISIBLE_MS = 5000;

type WaterUndoToastProps = {
  amountMl: number;
  onUndo: () => void;
  onClose: () => void;
};

// After a tap on the header button: what was added and an undo action. It
// closes by itself after a few seconds.
export default function WaterUndoToast({ amountMl, onUndo, onClose }: WaterUndoToastProps) {
  const { t } = useTranslation();

  useEffect(() => {
    const timer = window.setTimeout(onClose, UNDO_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [onClose]);

  return (
    <div className="fc-toast" role="status">
      <span className="fc-toast__text">{t('water.undo.added', { amount: amountMl })}</span>
      <button type="button" className="fc-toast__action" onClick={onUndo}>
        {t('water.undo.action')}
      </button>
    </div>
  );
}
