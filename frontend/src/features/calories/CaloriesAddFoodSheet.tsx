import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { FoodMeal, NewFoodEntry } from '../../api/caloriesTypes';
import { FOOD_MEALS } from '../../api/caloriesTypes';
import type { ProductSuggestion } from '../../api/productsTypes';
import NavIcon from '../../components/layout/NavIcon';
import BaseSegmentedControl from '../../components/ui/BaseSegmentedControl';
import ProductSearch from '../fridges/ProductSearch';
import { useCurrentFridge } from '../fridges/useFridges';
import { formatDecimal, getDefaultMeal, parseAmount, toGrams } from './caloriesFormat';

type CaloriesAddFoodSheetProps = {
  dateKey: string;
  isSaving: boolean;
  hasError: boolean;
  onAdd: (entry: NewFoodEntry) => void;
  onClose: () => void;
};

type AmountUnit = 'g' | 'pcs';

// Add food (BottomSheet; a centred dialog from 1024 px): find a product,
// choose the meal, give grams or pieces. The button repeats the result.
export default function CaloriesAddFoodSheet({
  dateKey,
  isSaving,
  hasError,
  onAdd,
  onClose,
}: CaloriesAddFoodSheetProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const amountId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const fridge = useCurrentFridge();
  const [product, setProduct] = useState<ProductSuggestion | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [meal, setMeal] = useState<FoodMeal>(() => getDefaultMeal(new Date().getHours()));
  const [unit, setUnit] = useState<AmountUnit>('g');
  const [amountText, setAmountText] = useState('');

  // Focus moves into the sheet and returns to the opener when it closes.
  useEffect(() => {
    const opener = document.activeElement;
    sheetRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement) {
        opener.focus();
      }
    };
  }, []);

  const gramsPerPiece = product?.gramsPerPiece ?? null;
  const amount = parseAmount(amountText);
  const grams = amount === null ? null : toGrams(amount, unit, gramsPerPiece);
  const catalogProduct = product?.catalogProduct ?? null;
  const canSubmit = catalogProduct !== null && grams !== null && !isSaving;

  function handleSelect(suggestion: ProductSuggestion) {
    if (suggestion.catalogProduct === null) {
      setProduct(null);
      setIsMissing(true);
      return;
    }
    setIsMissing(false);
    setProduct(suggestion);
    setUnit(suggestion.gramsPerPiece && suggestion.unit === 'pcs' ? 'pcs' : 'g');
  }

  function handleSubmit() {
    if (catalogProduct === null || grams === null) {
      return;
    }
    onAdd({ kind: 'catalog', day: dateKey, meal, catalogProduct, amountG: grams });
  }

  const unitOptions: Array<{ value: AmountUnit; label: string }> = [
    { value: 'g', label: t('calories.add.unitGrams') },
  ];
  if (gramsPerPiece !== null) {
    unitOptions.push({ value: 'pcs', label: t('calories.add.unitPieces') });
  }

  const resultText =
    grams === null
      ? t('calories.add.submit')
      : unit === 'pcs'
        ? t('calories.add.submitPieces', {
            amount: formatDecimal(amount ?? 0),
            grams: formatDecimal(grams),
          })
        : t('calories.add.submitGrams', { amount: formatDecimal(grams) });

  return (
    <div
      className="fc-calories__scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={sheetRef}
        className="fc-sheet fc-calories__sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            onClose();
          }
        }}
      >
        <span className="fc-sheet__handle" aria-hidden="true" />
        <div className="fc-calories__sheethead">
          <h2 id={titleId} className="fc-sheet__title">
            {t('calories.add.title')}
          </h2>
          <button
            type="button"
            className="fc-iconbtn fc-iconbtn--ghost"
            aria-label={t('calories.add.close')}
            onClick={onClose}
          >
            <NavIcon name="close" />
          </button>
        </div>

        {fridge ? (
          <ProductSearch
            fridgeId={fridge.id}
            label={t('calories.add.searchLabel')}
            placeholder={t('calories.add.searchPlaceholder')}
            onSelect={handleSelect}
            onSubmit={() => setIsMissing(true)}
          />
        ) : (
          <p className="fc-field__hint">{t('calories.add.noFridge')}</p>
        )}
        {isMissing && (
          <p className="fc-field__error" role="alert">
            {t('calories.add.notInCatalog')}
          </p>
        )}

        {product && (
          <>
            <p className="fc-calories__chosen">{product.name}</p>
            <div className="fc-field">
              <span className="fc-field__label">{t('calories.add.meal')}</span>
              <BaseSegmentedControl
                label={t('calories.add.meal')}
                options={FOOD_MEALS.map((value) => ({
                  value,
                  label: t(`calories.meal.${value}`),
                }))}
                value={meal}
                onSelect={setMeal}
              />
            </div>
            <div className="fc-field">
              <label className="fc-field__label" htmlFor={amountId}>
                {t('calories.add.amount')}
              </label>
              <div className="fc-calories__amountrow">
                <input
                  id={amountId}
                  className="fc-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amountText}
                  onChange={(event) => setAmountText(event.target.value)}
                />
                {unitOptions.length > 1 && (
                  <BaseSegmentedControl
                    label={t('calories.add.unit')}
                    options={unitOptions}
                    value={unit}
                    onSelect={setUnit}
                  />
                )}
              </div>
            </div>
          </>
        )}

        {hasError && (
          <p className="fc-field__error" role="alert">
            {t('calories.error.save')}
          </p>
        )}
        <button
          type="button"
          className="fc-btn fc-btn--primary fc-btn--block"
          disabled={!canSubmit}
          onClick={handleSubmit}
        >
          {resultText}
        </button>
      </div>
    </div>
  );
}
