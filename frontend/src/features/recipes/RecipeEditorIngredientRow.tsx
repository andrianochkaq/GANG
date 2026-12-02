import { useTranslation } from 'react-i18next';

import type { ProductUnit } from '../../api/fridgeItemsTypes';
import { isProductUnit, PRODUCT_UNITS } from '../../api/fridgeItemsTypes';
import type { ProductSuggestion } from '../../api/productsTypes';
import NavIcon from '../../components/layout/NavIcon';
import ProductNameField from '../fridge/ProductNameField';
import type { IngredientRowState } from './recipeForm';

type RecipeEditorIngredientRowProps = {
  row: IngredientRowState;
  position: number;
  isFirst: boolean;
  isLast: boolean;
  // Without a fridge the catalog suggestions cannot be asked for.
  fridgeId: string | undefined;
  nameError?: string;
  quantityError?: string;
  onChange: (patch: Partial<IngredientRowState>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
};

// One ingredient row of the editor (AddProduct form style): the name with
// suggestions from the catalog, the amount with its unit, and the tools to
// move the row up or down or to remove it.
export default function RecipeEditorIngredientRow({
  row,
  position,
  isFirst,
  isLast,
  fridgeId,
  nameError,
  quantityError,
  onChange,
  onMove,
  onRemove,
}: RecipeEditorIngredientRowProps) {
  const { t } = useTranslation();
  const label = t('recipes.editor.ingredientName', { position });

  function handlePick(suggestion: ProductSuggestion) {
    onChange({
      name: suggestion.name,
      catalogProduct: suggestion.catalogProduct,
      unit: isProductUnit(suggestion.unit) ? suggestion.unit : row.unit,
    });
  }

  return (
    <li className="fc-recipeeditor__row">
      {fridgeId ? (
        <ProductNameField
          fridgeId={fridgeId}
          label={label}
          placeholder={t('recipes.editor.ingredientPlaceholder')}
          value={row.name}
          error={nameError ? t(`recipes.editor.error.${nameError}`) : null}
          onChange={(name) => onChange({ name, catalogProduct: null })}
          onPick={handlePick}
        />
      ) : (
        <div className="fc-field">
          <label className="fc-field__label">
            {label}
            <input
              className="fc-input fc-input--md"
              value={row.name}
              onChange={(event) => onChange({ name: event.target.value, catalogProduct: null })}
            />
          </label>
        </div>
      )}
      <div className="fc-field">
        <div className="fc-inputrow">
          <input
            className="fc-input fc-input--md"
            inputMode="decimal"
            autoComplete="off"
            aria-label={t('recipes.editor.ingredientQuantity', { position })}
            placeholder={t('recipes.editor.quantityPlaceholder')}
            aria-invalid={quantityError ? true : undefined}
            value={row.quantity}
            onChange={(event) => onChange({ quantity: event.target.value })}
          />
          <select
            className="fc-select fc-unitselect"
            aria-label={t('recipes.editor.ingredientUnit', { position })}
            value={row.unit}
            onChange={(event) => onChange({ unit: event.target.value as ProductUnit })}
          >
            {PRODUCT_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {t(`fridge.units.${unit}`)}
              </option>
            ))}
          </select>
        </div>
        {quantityError && (
          <p className="fc-field__error" role="alert">
            {t(`recipes.editor.error.${quantityError}`)}
          </p>
        )}
      </div>
      <div className="fc-recipeeditor__tools">
        <button
          type="button"
          className="fc-iconbtn fc-iconbtn--ghost fc-recipeeditor__up"
          aria-label={t('recipes.editor.moveIngredientUp', { position })}
          disabled={isFirst}
          onClick={() => onMove(-1)}
        >
          <NavIcon name="chevron" />
        </button>
        <button
          type="button"
          className="fc-iconbtn fc-iconbtn--ghost fc-recipeeditor__down"
          aria-label={t('recipes.editor.moveIngredientDown', { position })}
          disabled={isLast}
          onClick={() => onMove(1)}
        >
          <NavIcon name="chevron" />
        </button>
        <button
          type="button"
          className="fc-iconbtn fc-iconbtn--danger"
          aria-label={t('recipes.editor.removeIngredient', { position })}
          onClick={onRemove}
        >
          <NavIcon name="trash" />
        </button>
      </div>
    </li>
  );
}
