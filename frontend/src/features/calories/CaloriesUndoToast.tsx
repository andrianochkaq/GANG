import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

const UNDO_VISIBLE_MS = 5000;

type CaloriesUndoToastProps = {
  name: string;
  onUndo: () => void;
  onClose: () => void;
};

// After a removal: what went and an undo action. It closes by itself.
export default function CaloriesUndoToast({ name, onUndo, onClose }: CaloriesUndoToastProps) {
  const { t } = useTranslation();

  useEffect(() => {
    const timer = window.setTimeout(onClose, UNDO_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [onClose]);

  return (
    <div className="fc-toast" role="status">
      <span className="fc-toast__text">{t('calories.undo.removed', { name })}</span>
      <button type="button" className="fc-toast__action" onClick={onUndo}>
        {t('calories.undo.action')}
      </button>
    </div>
  );
}
