import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import type {
  FridgeItem,
  WriteOff,
  WriteOffLineInput,
  WriteOffReason,
} from '../../api/fridgeItemsTypes';
import NavIcon from '../../components/layout/NavIcon';
import { useModalFocus } from '../shopping/useModalFocus';
import { formatQuantity, stepFor } from './productFormat';
import { parseQuantity, quantityInputText } from './quantityInput';
import { buildEatenLine, getPartialStart, getRemainder, stepAmount } from './writeOffAmounts';
import { useWriteOff } from './useWriteOff';

type Choice = 'yes' | 'no' | 'partial';

const CHOICES: readonly Choice[] = ['yes', 'no', 'partial'];

type WriteOffDialogProps = {
  fridgeId: string;
  // The fridge item that matches what was just eaten.
  item: FridgeItem;
  // What was eaten, in grams.
  eatenG: number;
  reason: WriteOffReason;
  // What just happened, shown above the question (for example, food was added).
  kicker?: string;
  onWrittenOff: (record: WriteOff, fridgeId: string) => void;
  onClose: () => void;
};

// «Write this off from the refrigerator?» (board WriteOff3): Yes takes what
// was eaten, No leaves the fridge as it is, Partially asks for the amount.
// A bottom sheet on phones, a centred dialog from 1024 px (BottomSheet.md).
export default function WriteOffDialog({
  fridgeId,
  item,
  eatenG,
  reason,
  kicker,
  onWrittenOff,
  onClose,
}: WriteOffDialogProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  const writeOff = useWriteOff();
  const [choice, setChoice] = useState<Choice>('yes');
  const [amountText, setAmountText] = useState(() =>
    quantityInputText(getPartialStart(item, eatenG)),
  );
  const [errorText, setErrorText] = useState<string | null>(null);

  useModalFocus(dialogRef, onClose);

  const unitLabel = t(`fridge.units.${item.unit}`);
  const partialAmount = parseQuantity(amountText);
  const isPartialValid = partialAmount !== null && partialAmount <= item.quantity;
  const eatenLine = buildEatenLine(item, eatenG);

  function getLine(): WriteOffLineInput | null {
    if (choice === 'yes') {
      return eatenLine;
    }
    if (choice === 'partial' && partialAmount !== null && isPartialValid) {
      // Exactly what was entered, in the item's own unit.
      return { item: item.id, amount: partialAmount };
    }
    return null;
  }

  const line = getLine();

  function formatLine(target: WriteOffLineInput): string {
    return `${formatQuantity(target.amount)} ${t(`fridge.units.${target.unit ?? item.unit}`)}`;
  }

  function getRemainderText(): string | null {
    if (!line) {
      return null;
    }
    const left = getRemainder(item, line);
    if (left === null) {
      return null;
    }
    return left === 0
      ? t('writeOff.remainderNone')
      : t('writeOff.remainder', {
          left: `${formatQuantity(left)} ${unitLabel}`,
        });
  }

  function handleStep(direction: 1 | -1) {
    setAmountText(quantityInputText(stepAmount(item, partialAmount ?? 0, direction)));
  }

  async function handleConfirm() {
    if (choice === 'no' || !line) {
      onClose();
      return;
    }
    setErrorText(null);
    try {
      const record = await writeOff.mutateAsync({
        fridgeId,
        lines: [line],
        reason,
      });
      onWrittenOff(record, fridgeId);
      onClose();
    } catch (failure) {
      const message = getAuthErrorMessageKey(failure);
      setErrorText(t(message.key, { detail: message.detail }));
    }
  }

  const submitLabel = line
    ? t('writeOff.submit', { amount: formatLine(line) })
    : t('writeOff.done');
  const remainderText = getRemainderText();

  return (
    <div className="fc-modal">
      <div className="fc-modal__scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="write-off-title"
        aria-describedby="write-off-text"
        className="fc-modal__sheet fc-writeoff"
      >
        <span className="fc-modal__handle" aria-hidden="true" />
        {kicker && <span className="fc-sheet__kicker">{kicker}</span>}
        <h2 id="write-off-title" className="fc-modal__title">
          {t('writeOff.title')}
        </h2>
        <p id="write-off-text" className="fc-modal__text">
          {t('writeOff.text', {
            name: item.name,
            quantity: `${formatQuantity(item.quantity)} ${unitLabel}`,
          })}
        </p>

        <div role="radiogroup" aria-label={t('writeOff.title')} className="fc-choice fc-choice--3">
          {CHOICES.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={choice === option}
              onClick={() => setChoice(option)}
            >
              {t(`writeOff.choice.${option}`)}
            </button>
          ))}
        </div>

        {choice === 'partial' && (
          <div className="fc-field">
            <label htmlFor="write-off-amount" className="fc-field__label">
              {t('writeOff.amountLabel', { unit: unitLabel })}
            </label>
            <div className="fc-stepper fc-stepper--lg">
              <button
                type="button"
                aria-label={t('writeOff.decrease', {
                  step: `${formatQuantity(stepFor(item.unit))} ${unitLabel}`,
                  name: item.name,
                })}
                onClick={() => handleStep(-1)}
              >
                <NavIcon name="minus" />
              </button>
              <input
                id="write-off-amount"
                type="text"
                inputMode="decimal"
                aria-invalid={!isPartialValid || undefined}
                value={amountText}
                onChange={(event) => setAmountText(event.target.value)}
              />
              <button
                type="button"
                aria-label={t('writeOff.increase', {
                  step: `${formatQuantity(stepFor(item.unit))} ${unitLabel}`,
                  name: item.name,
                })}
                onClick={() => handleStep(1)}
              >
                <NavIcon name="plus" />
              </button>
            </div>
            {!isPartialValid && (
              <span className="fc-field__error" role="alert">
                {t('writeOff.amountError', {
                  max: `${formatQuantity(item.quantity)} ${unitLabel}`,
                })}
              </span>
            )}
          </div>
        )}

        {choice !== 'no' && remainderText && <p className="fc-modal__text">{remainderText}</p>}
        {choice === 'no' && <p className="fc-modal__text">{t('writeOff.noChange')}</p>}

        {errorText && (
          <p className="fc-field__error" role="alert">
            {errorText}
          </p>
        )}

        <button
          type="button"
          className="fc-btn fc-btn--primary fc-btn--block"
          disabled={writeOff.isPending || (choice === 'partial' && !line)}
          onClick={() => void handleConfirm()}
        >
          {choice === 'no' ? t('writeOff.done') : submitLabel}
        </button>
      </div>
    </div>
  );
}
