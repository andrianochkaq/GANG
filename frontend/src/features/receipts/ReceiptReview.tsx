import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import { MAX_BULK_ITEMS } from '../../api/fridgeItemsTypes';
import type { Receipt } from '../../api/receiptsTypes';
import { APP_PATHS } from '../../routes/paths';
import { formatReceiptTime } from './receiptTime';
import type { DraftLine, LineErrors } from './receiptFormat';
import { checkLine, hasErrors, toDraftLines, toNewItems } from './receiptFormat';
import ReceiptLineRow from './ReceiptLineRow';
import { useAddFromReceipt } from './useReceipt';

type ReceiptReviewProps = {
  fridgeId: string;
  receipt: Receipt;
  onRetake: () => void;
};

// The lines read from the receipt, each one ticked, editable and checked
// before anything is saved. Confirm sends the ticked lines as edited.
export default function ReceiptReview({ fridgeId, receipt, onRetake }: ReceiptReviewProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const addItems = useAddFromReceipt(fridgeId);
  const [lines, setLines] = useState<DraftLine[]>(() => toDraftLines(receipt.lines));
  const [errors, setErrors] = useState<Record<string, LineErrors>>({});
  const [openKeys, setOpenKeys] = useState<ReadonlySet<string>>(new Set());

  const included = lines.filter((line) => line.isIncluded);
  const doubtful = included.filter((line) => line.isDoubtful);
  const isTooMany = included.length > MAX_BULK_ITEMS;
  const hasLineErrors = Object.values(errors).some(hasErrors);

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
    // A fixed field stops being red at once.
    setErrors((current) => {
      if (!current[key]) return current;
      const line = lines.find((row) => row.key === key);
      return line ? { ...current, [key]: checkLine({ ...line, ...patch }) } : current;
    });
  }

  function toggleOpen(key: string) {
    setOpenKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function confirm() {
    const found: Record<string, LineErrors> = {};
    for (const line of included) {
      const lineErrors = checkLine(line);
      if (hasErrors(lineErrors)) found[line.key] = lineErrors;
    }
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setOpenKeys((current) => new Set([...current, ...Object.keys(found)]));
      return;
    }
    addItems.mutate(toNewItems(lines), { onSuccess: () => navigate(APP_PATHS.fridge) });
  }

  const serverError = addItems.isError ? getAuthErrorMessageKey(addItems.error) : null;

  return (
    <>
      <div className="fc-card fc-receipt__summary">
        <div className="fc-receipt__paper" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="fc-receipt__summarytext">
          <p className="fc-receipt__summarytitle">
            {t('receipt.when', { when: formatReceiptTime(t, i18n.language, receipt.createdAt) })}
          </p>
          <p className="fc-receipt__summarymeta">
            {t('receipt.found', { count: receipt.lines.length })}
          </p>
        </div>
        <button type="button" className="fc-btn fc-btn--sm fc-btn--tonal" onClick={onRetake}>
          {t('receipt.retake')}
        </button>
      </div>

      <ul className="fc-card fc-receipt__lines" aria-label={t('receipt.linesLabel')}>
        {lines.map((line) => (
          <ReceiptLineRow
            key={line.key}
            line={line}
            errors={errors[line.key]}
            isOpen={openKeys.has(line.key)}
            onToggleOpen={() => toggleOpen(line.key)}
            onChange={(patch) => updateLine(line.key, patch)}
          />
        ))}
      </ul>

      {doubtful.length > 0 && (
        <div className="fc-banner fc-receipt__doubt">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3l10 18H2z" />
            <path d="M12 10v4M12 17h.01" />
          </svg>
          <span>
            {t('receipt.doubtful', {
              count: doubtful.length,
              names: doubtful.map((line) => `«${line.name.trim() || '—'}»`).join(', '),
            })}
          </span>
        </div>
      )}

      <div className="fc-receipt__confirm">
        {hasLineErrors && (
          <p className="fc-field__error" role="alert">
            {t('receipt.fixLines')}
          </p>
        )}
        {isTooMany && (
          <p className="fc-field__error" role="alert">
            {t('receipt.tooMany', { max: MAX_BULK_ITEMS })}
          </p>
        )}
        {serverError && (
          <p className="fc-field__error" role="alert">
            {t(serverError.key, { detail: serverError.detail })}
          </p>
        )}
        <button
          type="button"
          className="fc-btn fc-btn--primary fc-btn--block"
          disabled={included.length === 0 || isTooMany || addItems.isPending}
          onClick={confirm}
        >
          {included.length === 0
            ? t('receipt.nothingPicked')
            : t('receipt.add', { count: included.length })}
        </button>
        <p className="fc-receipt__note">{t('receipt.expiryNote')}</p>
      </div>
    </>
  );
}
