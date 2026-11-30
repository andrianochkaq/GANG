import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  FOOD_MEALS,
  FOOD_NAME_MAX_LENGTH,
  MAX_FOOD_AMOUNT_G,
  MIN_FOOD_AMOUNT_G,
} from '../../api/foodTypes';
import type { FoodMeal, NewFoodEntry } from '../../api/foodTypes';
import { fridgeItemsApi } from '../../api/fridgeItems';
import type { FridgeItem, WriteOff } from '../../api/fridgeItemsTypes';
import BaseSegmentedControl from '../../components/ui/BaseSegmentedControl';
import WriteOffDialog from '../fridge/WriteOffDialog';
import { fridgeItemsKey } from '../fridge/useFridgeItems';
import ProductSearch from '../fridges/ProductSearch';
import { useCurrentFridge } from '../fridges/useFridges';
import { useModalFocus } from '../shopping/useModalFocus';
import { findFridgeMatch } from './caloriesFridge';
import { parseDecimal } from './caloriesFormat';
import { useAddFood } from './useCalories';

type CaloriesAddFoodSheetProps = {
  dateKey: string;
  defaultMeal: FoodMeal;
  // The fridge was written off after the food was added (FC-606).
  onWrittenOff: (record: WriteOff, fridgeId: string) => void;
  onClose: () => void;
};

type PickedFood = {
  name: string;
  // The catalog product, or null for a name typed by the person.
  catalogProduct: string | null;
};

type AmountMode = 'grams' | 'pieces';

// A fridge item that matches the food just added, and how much was eaten.
type PendingWriteOff = { item: FridgeItem; eatenG: number };

// The sheet that adds food: find a product, say how much (grams, or pieces
// of a known weight), pick the meal. A name that is not in the catalog also
// needs its calories per 100 g. When the fridge has the food, the sheet then
// asks whether to write it off (WriteOffDialog). A bottom sheet on phones, a
// centred dialog from 1024 px (BottomSheet.md).
export default function CaloriesAddFoodSheet({
  dateKey,
  defaultMeal,
  onWrittenOff,
  onClose,
}: CaloriesAddFoodSheetProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  const fridgeId = useCurrentFridge()?.id;
  const queryClient = useQueryClient();
  const addFood = useAddFood();
  const [pendingWriteOff, setPendingWriteOff] = useState<PendingWriteOff | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [picked, setPicked] = useState<PickedFood | null>(null);
  const [typedName, setTypedName] = useState('');
  const [meal, setMeal] = useState<FoodMeal>(defaultMeal);
  const [mode, setMode] = useState<AmountMode>('grams');
  const [gramsText, setGramsText] = useState('');
  const [pieceCountText, setPieceCountText] = useState('');
  const [pieceWeightText, setPieceWeightText] = useState('');
  const [kcalText, setKcalText] = useState('');
  const [errorKey, setErrorKey] = useState<string | null>(null);

  useModalFocus(dialogRef, onClose);

  const isCustomName = picked !== null && picked.catalogProduct === null;

  function readAmount(): number | null {
    if (mode === 'grams') {
      return parseDecimal(gramsText);
    }
    const count = parseDecimal(pieceCountText);
    const weight = parseDecimal(pieceWeightText);
    return count === null || weight === null ? null : count * weight;
  }

  // Looks for the food in the fridge. No fridge, no match or a failed
  // lookup all end the same way: the sheet closes and the fridge is not touched.
  async function askToWriteOff(food: PickedFood, eatenG: number) {
    if (!fridgeId) {
      onClose();
      return;
    }
    setIsLookingUp(true);
    try {
      const items = await queryClient.fetchQuery({
        queryKey: fridgeItemsKey(fridgeId),
        queryFn: () => fridgeItemsApi.listItems(fridgeId),
      });
      const item = findFridgeMatch(items, food);
      if (item) {
        setPendingWriteOff({ item, eatenG });
        return;
      }
    } catch {
      // The food is already in the diary; the question is only an extra.
    }
    onClose();
  }

  function handleSubmit() {
    if (!picked) {
      return;
    }
    const amountG = readAmount();
    if (amountG === null || amountG < MIN_FOOD_AMOUNT_G || amountG > MAX_FOOD_AMOUNT_G) {
      setErrorKey(mode === 'grams' ? 'calories.add.error.amount' : 'calories.add.error.pieces');
      return;
    }
    const base = { day: dateKey, meal, amountG };
    let entry: NewFoodEntry;
    if (picked.catalogProduct !== null) {
      entry = { ...base, catalogProduct: picked.catalogProduct };
    } else {
      const kcalPer100g = parseDecimal(kcalText);
      if (kcalPer100g === null) {
        setErrorKey('calories.add.error.kcal');
        return;
      }
      entry = { ...base, name: picked.name, kcalPer100g };
    }
    setErrorKey(null);
    addFood.mutate(entry, {
      onSuccess: () => void askToWriteOff(picked, amountG),
    });
  }

  function handleTypedNameSubmit() {
    const name = typedName.trim();
    if (name) {
      setPicked({ name, catalogProduct: null });
    }
  }

  if (pendingWriteOff && fridgeId) {
    return (
      <WriteOffDialog
        fridgeId={fridgeId}
        item={pendingWriteOff.item}
        eatenG={pendingWriteOff.eatenG}
        reason="calories"
        kicker={t('calories.add.added')}
        onWrittenOff={onWrittenOff}
        onClose={onClose}
      />
    );
  }

  return (
    <div className="fc-modal">
      <div className="fc-modal__scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="calories-add-title"
        className="fc-modal__sheet fc-foodsheet"
      >
        <span className="fc-modal__handle" aria-hidden="true" />
        <h2 id="calories-add-title" className="fc-modal__title">
          {t('calories.add.title')}
        </h2>

        {picked ? (
          <div className="fc-field">
            <span className="fc-field__label">{t('calories.add.product')}</span>
            <div className="fc-card__head">
              <strong>{picked.name}</strong>
              <button type="button" className="fc-field__link" onClick={() => setPicked(null)}>
                {t('calories.add.change')}
              </button>
            </div>
          </div>
        ) : fridgeId ? (
          <ProductSearch
            fridgeId={fridgeId}
            label={t('calories.add.search')}
            placeholder={t('calories.add.searchPlaceholder')}
            onSelect={(suggestion) =>
              setPicked({
                name: suggestion.name,
                catalogProduct: suggestion.catalogProduct,
              })
            }
            onSubmit={(text) => setPicked({ name: text, catalogProduct: null })}
          />
        ) : (
          <div className="fc-field">
            <label htmlFor="calories-add-name" className="fc-field__label">
              {t('calories.add.search')}
            </label>
            <div className="fc-inputrow">
              <input
                id="calories-add-name"
                className="fc-input"
                type="text"
                maxLength={FOOD_NAME_MAX_LENGTH}
                value={typedName}
                onChange={(event) => setTypedName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    handleTypedNameSubmit();
                  }
                }}
              />
              <button
                type="button"
                className="fc-btn fc-btn--tonal"
                onClick={handleTypedNameSubmit}
              >
                {t('calories.add.next')}
              </button>
            </div>
          </div>
        )}

        {picked && (
          <>
            <BaseSegmentedControl
              label={t('calories.add.meal')}
              options={FOOD_MEALS.map((value) => ({
                value,
                label: t(`calories.meal.${value}`),
              }))}
              value={meal}
              onSelect={setMeal}
            />
            <BaseSegmentedControl<AmountMode>
              label={t('calories.add.mode')}
              options={[
                { value: 'grams', label: t('calories.add.grams') },
                { value: 'pieces', label: t('calories.add.pieces') },
              ]}
              value={mode}
              onSelect={setMode}
            />
            {mode === 'grams' ? (
              <div className="fc-field">
                <label htmlFor="calories-add-grams" className="fc-field__label">
                  {t('calories.add.amountGrams')}
                </label>
                <input
                  id="calories-add-grams"
                  className="fc-input"
                  type="text"
                  inputMode="decimal"
                  value={gramsText}
                  onChange={(event) => setGramsText(event.target.value)}
                />
              </div>
            ) : (
              <div className="fc-inputrow">
                <div className="fc-field">
                  <label htmlFor="calories-add-count" className="fc-field__label">
                    {t('calories.add.pieceCount')}
                  </label>
                  <input
                    id="calories-add-count"
                    className="fc-input"
                    type="text"
                    inputMode="decimal"
                    value={pieceCountText}
                    onChange={(event) => setPieceCountText(event.target.value)}
                  />
                </div>
                <div className="fc-field">
                  <label htmlFor="calories-add-weight" className="fc-field__label">
                    {t('calories.add.pieceWeight')}
                  </label>
                  <input
                    id="calories-add-weight"
                    className="fc-input"
                    type="text"
                    inputMode="decimal"
                    value={pieceWeightText}
                    onChange={(event) => setPieceWeightText(event.target.value)}
                  />
                </div>
              </div>
            )}
            {isCustomName && (
              <div className="fc-field">
                <label htmlFor="calories-add-kcal" className="fc-field__label">
                  {t('calories.add.kcalPer100g')}
                </label>
                <input
                  id="calories-add-kcal"
                  className="fc-input"
                  type="text"
                  inputMode="decimal"
                  value={kcalText}
                  onChange={(event) => setKcalText(event.target.value)}
                />
                <span className="fc-field__hint">{t('calories.add.kcalHint')}</span>
              </div>
            )}
          </>
        )}

        {errorKey && (
          <p className="fc-field__error" role="alert">
            {t(errorKey)}
          </p>
        )}
        {addFood.isError && (
          <p className="fc-field__error" role="alert">
            {t('calories.add.error.save')}
          </p>
        )}

        <div className="fc-modal__actions">
          <button type="button" className="fc-btn fc-btn--neutral" onClick={onClose}>
            {t('calories.add.cancel')}
          </button>
          <button
            type="button"
            className="fc-btn fc-btn--primary"
            disabled={!picked || addFood.isPending || isLookingUp}
            onClick={handleSubmit}
          >
            {t('calories.add.submit')}
          </button>
        </div>
      </div>
    </div>
  );
}
