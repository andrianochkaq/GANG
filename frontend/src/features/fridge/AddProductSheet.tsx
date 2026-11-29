import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import type { ProductUnit } from '../../api/fridgeItemsTypes';
import { isProductUnit, PRODUCT_UNITS } from '../../api/fridgeItemsTypes';
import type { ProductSuggestion } from '../../api/productsTypes';
import NavIcon from '../../components/layout/NavIcon';
import { APP_PATHS } from '../../routes/paths';
import { useCurrentFridge } from '../fridges/useFridges';
import CategoryChips from './CategoryChips';
import ProductNameField from './ProductNameField';
import { addDays } from './productFormat';
import { parseQuantity } from './quantityInput';
import { useAddItem } from './useFridgeItems';

// Use-by presets of the AddProduct board, in days.
const EXPIRY_PRESETS = [
  { id: 'days3', days: 3 },
  { id: 'week', days: 7 },
  { id: 'month', days: 30 },
] as const;
type ExpiryChoice = (typeof EXPIRY_PRESETS)[number]['id'] | 'date' | null;

// The fridge search hands a catalog suggestion over to fill the form.
export type AddProductLocationState = { suggestion?: ProductSuggestion } | null;

type FormState = {
  name: string;
  catalogProduct: string | null;
  category: string | null;
  quantity: string;
  unit: ProductUnit;
  expiry: ExpiryChoice;
  date: string;
};

function fromSuggestion(suggestion: ProductSuggestion | undefined): FormState {
  return {
    name: suggestion?.name ?? '',
    catalogProduct: suggestion?.catalogProduct ?? null,
    category: suggestion?.category ?? null,
    quantity: '',
    unit: suggestion && isProductUnit(suggestion.unit) ? suggestion.unit : 'pcs',
    expiry: null,
    date: '',
  };
}

// The add product screen (board AddProduct): name with suggestions,
// category, amount and unit, use-by date, and a way to add a whole receipt
// (FC-405). The barcode button (FC-408) comes with its ticket.
export default function AddProductSheet() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const fridge = useCurrentFridge();
  const addItem = useAddItem(fridge?.id ?? '');
  const handedOver = (location.state as AddProductLocationState)?.suggestion;
  const [form, setForm] = useState<FormState>(() => fromSuggestion(handedOver));
  const [errors, setErrors] = useState<{ name?: string; quantity?: string; date?: string }>({});
  const [added, setAdded] = useState<string | null>(null);
  const keepAddingRef = useRef(false);
  const quantityId = useId();
  const unitId = useId();
  const dateId = useId();

  function update(patch: Partial<FormState>) {
    setForm((current) => ({ ...current, ...patch }));
  }

  function pickSuggestion(suggestion: ProductSuggestion) {
    update({
      name: suggestion.name,
      catalogProduct: suggestion.catalogProduct,
      category: suggestion.category,
      unit: isProductUnit(suggestion.unit) ? suggestion.unit : form.unit,
    });
    setErrors((current) => ({ ...current, name: undefined }));
  }

  function expiresAt(): string | null {
    if (form.expiry === 'date') return form.date || null;
    const preset = EXPIRY_PRESETS.find((item) => item.id === form.expiry);
    return preset ? addDays(preset.days) : null;
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const shouldKeepAdding = keepAddingRef.current;
    keepAddingRef.current = false;
    const name = form.name.trim();
    const quantity = parseQuantity(form.quantity);
    const nextErrors = {
      name: name ? undefined : t('fridge.form.nameRequired'),
      quantity: quantity === null ? t('fridge.form.quantityInvalid') : undefined,
      date: form.expiry === 'date' && !form.date ? t('fridge.form.dateRequired') : undefined,
    };
    setErrors(nextErrors);
    if (!fridge || nextErrors.name || nextErrors.quantity || nextErrors.date || quantity === null) {
      return;
    }
    setAdded(null);
    addItem.mutate(
      {
        name,
        quantity,
        unit: form.unit,
        catalogProduct: form.catalogProduct,
        category: form.category,
        expiresAt: expiresAt(),
      },
      {
        onSuccess: (item) => {
          if (shouldKeepAdding) {
            setForm(fromSuggestion(undefined));
            setAdded(t('fridge.form.added', { name: item.name }));
          } else {
            navigate(APP_PATHS.fridge);
          }
        },
      },
    );
  }

  const serverError = addItem.isError ? getAuthErrorMessageKey(addItem.error) : null;

  return (
    <section className="fc-subscreen" aria-labelledby="add-title">
      <header className="fc-subscreen__head">
        <Link to={APP_PATHS.fridge} className="fc-iconbtn" aria-label={t('fridge.backToFridge')}>
          <NavIcon name="back" />
        </Link>
        <div className="fc-subscreen__heading">
          <h1 id="add-title" className="fc-subscreen__title">
            {t('fridge.form.addTitle')}
          </h1>
          {fridge && (
            <p className="fc-subscreen__meta">{t('fridge.form.into', { name: fridge.name })}</p>
          )}
        </div>
      </header>

      <Link to={APP_PATHS.fridgeReceipt} className="fc-card fc-addfrom">
        <span className="fc-addfrom__icon" aria-hidden="true">
          <NavIcon name="receipt" />
        </span>
        <span className="fc-addfrom__text">
          <span className="fc-addfrom__title">{t('receipt.entryTitle')}</span>
          <span className="fc-addfrom__meta">{t('receipt.entryText')}</span>
        </span>
        <span className="fc-addfrom__go" aria-hidden="true">
          <NavIcon name="forward" />
        </span>
      </Link>

      <form className="fc-formcard" onSubmit={handleSubmit} noValidate>
        {fridge && (
          <ProductNameField
            fridgeId={fridge.id}
            label={t('fridge.form.name')}
            placeholder={t('fridge.form.namePlaceholder')}
            value={form.name}
            error={errors.name}
            onChange={(name) => update({ name, catalogProduct: null })}
            onPick={pickSuggestion}
          />
        )}

        <CategoryChips value={form.category} onChange={(category) => update({ category })} />

        <div className="fc-field">
          <label htmlFor={quantityId} className="fc-field__label">
            {t('fridge.form.quantity')}
          </label>
          <div className="fc-inputrow">
            <input
              id={quantityId}
              className="fc-input fc-input--md"
              inputMode="decimal"
              autoComplete="off"
              value={form.quantity}
              aria-invalid={errors.quantity ? true : undefined}
              aria-describedby={errors.quantity ? `${quantityId}-error` : undefined}
              onChange={(event) => update({ quantity: event.target.value })}
            />
            <label htmlFor={unitId} className="fc-sr">
              {t('fridge.form.unit')}
            </label>
            <select
              id={unitId}
              className="fc-select fc-unitselect"
              value={form.unit}
              onChange={(event) => update({ unit: event.target.value as ProductUnit })}
            >
              {PRODUCT_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {t(`fridge.units.${unit}`)}
                </option>
              ))}
            </select>
          </div>
          {errors.quantity && (
            <p id={`${quantityId}-error`} className="fc-field__error" role="alert">
              {errors.quantity}
            </p>
          )}
        </div>

        <fieldset className="fc-field fc-fieldset">
          <legend className="fc-field__label">{t('fridge.form.expiry')}</legend>
          <div className="fc-chips">
            {EXPIRY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="fc-chip fc-chip--neutral"
                aria-pressed={form.expiry === preset.id}
                onClick={() => update({ expiry: form.expiry === preset.id ? null : preset.id })}
              >
                {t(`fridge.form.presets.${preset.id}`)}
              </button>
            ))}
            <button
              type="button"
              className="fc-chip fc-chip--neutral"
              aria-pressed={form.expiry === 'date'}
              onClick={() => update({ expiry: form.expiry === 'date' ? null : 'date' })}
            >
              {t('fridge.form.presets.date')}
            </button>
          </div>
          {form.expiry === 'date' && (
            <>
              <label htmlFor={dateId} className="fc-sr">
                {t('fridge.form.date')}
              </label>
              <input
                id={dateId}
                type="date"
                className="fc-input fc-input--md"
                value={form.date}
                min={addDays(0)}
                aria-invalid={errors.date ? true : undefined}
                onChange={(event) => update({ date: event.target.value })}
              />
              {errors.date && (
                <p className="fc-field__error" role="alert">
                  {errors.date}
                </p>
              )}
            </>
          )}
        </fieldset>

        {serverError && (
          <p className="fc-field__error" role="alert">
            {t(serverError.key, { detail: serverError.detail })}
          </p>
        )}
        {added && (
          <p className="fc-formcard__done" role="status">
            {added}
          </p>
        )}

        <div className="fc-formcard__actions">
          <button
            type="submit"
            className="fc-btn fc-btn--primary fc-btn--block"
            disabled={addItem.isPending}
          >
            {t('fridge.form.submit')}
          </button>
          <button
            type="submit"
            className="fc-btn fc-btn--text fc-btn--block"
            disabled={addItem.isPending}
            onClick={() => {
              keepAddingRef.current = true;
            }}
          >
            {t('fridge.form.submitMore')}
          </button>
        </div>
      </form>
    </section>
  );
}
