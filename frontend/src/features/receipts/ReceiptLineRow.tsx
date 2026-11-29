import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { ProductUnit } from '../../api/fridgeItemsTypes';
import { ITEM_NAME_MAX_LENGTH, PRODUCT_UNITS } from '../../api/fridgeItemsTypes';
import NavIcon from '../../components/layout/NavIcon';
import { CATEGORIES, categoryName, formatQuantity } from '../fridge/productFormat';
import { parseQuantity } from '../fridge/quantityInput';
import type { DraftLine, LineErrors } from './receiptFormat';

type ReceiptLineRowProps = {
  line: DraftLine;
  errors: LineErrors | undefined;
  isOpen: boolean;
  onToggleOpen: () => void;
  onChange: (patch: Partial<DraftLine>) => void;
};

// One line of the receipt: the tick says whether it goes into the fridge,
// the summary opens the fields to fix name, amount, unit, category and date.
export default function ReceiptLineRow({
  line,
  errors,
  isOpen,
  onToggleOpen,
  onChange,
}: ReceiptLineRowProps) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const name = line.name.trim() || t('receipt.noName');
  const amount = parseQuantity(line.quantity);
  const qtyText =
    amount === null ? '—' : `${formatQuantity(amount)} ${t(`fridge.units.${line.unit}`)}`;
  const until = line.expiresAt
    ? new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long' }).format(
        new Date(`${line.expiresAt}T00:00:00`),
      )
    : null;
  const note = line.isDoubtful
    ? t('receipt.checkName')
    : until
      ? t('receipt.noteUntil', { category: categoryName(t, line.category), date: until })
      : categoryName(t, line.category);

  const className = [
    'fc-receiptline',
    line.isIncluded ? '' : 'fc-receiptline--off',
    line.isDoubtful ? 'fc-receiptline--doubtful' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <li className={className}>
      <div className="fc-receiptline__top">
        <input
          type="checkbox"
          className="fc-check"
          checked={line.isIncluded}
          aria-label={t('receipt.include', { name })}
          onChange={(event) => onChange({ isIncluded: event.target.checked })}
        />
        <button
          type="button"
          className="fc-receiptline__summary"
          aria-expanded={isOpen}
          aria-controls={`${id}-edit`}
          aria-label={t('receipt.edit', { name })}
          onClick={onToggleOpen}
        >
          <span className="fc-receiptline__name">{name}</span>
          <span className="fc-receiptline__note">{note}</span>
        </button>
        <span className="fc-receiptline__qty">{qtyText}</span>
        <span className="fc-receiptline__chevron" aria-hidden="true">
          <NavIcon name="chevron" />
        </span>
      </div>

      {isOpen && (
        <div id={`${id}-edit`} className="fc-receiptline__edit">
          <div className="fc-field">
            <label htmlFor={`${id}-name`} className="fc-field__label">
              {t('fridge.form.name')}
            </label>
            <input
              id={`${id}-name`}
              className="fc-input fc-input--md"
              value={line.name}
              maxLength={ITEM_NAME_MAX_LENGTH}
              aria-invalid={errors?.name ? true : undefined}
              aria-describedby={errors?.name ? `${id}-name-error` : undefined}
              // A name the person typed is checked and no longer the catalog match.
              onChange={(event) =>
                onChange({ name: event.target.value, catalogProduct: null, isDoubtful: false })
              }
            />
            {errors?.name && (
              <p id={`${id}-name-error`} className="fc-field__error">
                {t('fridge.form.nameRequired')}
              </p>
            )}
          </div>

          <div className="fc-field">
            <label htmlFor={`${id}-qty`} className="fc-field__label">
              {t('fridge.form.quantity')}
            </label>
            <div className="fc-inputrow">
              <input
                id={`${id}-qty`}
                className="fc-input fc-input--md"
                inputMode="decimal"
                autoComplete="off"
                value={line.quantity}
                aria-invalid={errors?.quantity ? true : undefined}
                aria-describedby={errors?.quantity ? `${id}-qty-error` : undefined}
                onChange={(event) => onChange({ quantity: event.target.value })}
              />
              <label htmlFor={`${id}-unit`} className="fc-sr">
                {t('fridge.form.unit')}
              </label>
              <select
                id={`${id}-unit`}
                className="fc-select fc-unitselect"
                value={line.unit}
                onChange={(event) => onChange({ unit: event.target.value as ProductUnit })}
              >
                {PRODUCT_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {t(`fridge.units.${unit}`)}
                  </option>
                ))}
              </select>
            </div>
            {errors?.quantity && (
              <p id={`${id}-qty-error`} className="fc-field__error">
                {t('fridge.form.quantityInvalid')}
              </p>
            )}
          </div>

          <div className="fc-receiptline__pair">
            <div className="fc-field">
              <label htmlFor={`${id}-category`} className="fc-field__label">
                {t('fridge.form.category')}
              </label>
              <select
                id={`${id}-category`}
                className="fc-select"
                value={line.category}
                onChange={(event) => onChange({ category: event.target.value })}
              >
                {CATEGORIES.map((option) => (
                  <option key={option.slug} value={option.slug}>
                    {categoryName(t, option.slug)}
                  </option>
                ))}
              </select>
            </div>
            <div className="fc-field">
              <label htmlFor={`${id}-date`} className="fc-field__label">
                {t('fridge.form.expiry')}
              </label>
              <input
                id={`${id}-date`}
                type="date"
                className="fc-input fc-input--md"
                value={line.expiresAt}
                onChange={(event) => onChange({ expiresAt: event.target.value })}
              />
            </div>
          </div>
        </div>
      )}
    </li>
  );
}
