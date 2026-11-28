import { useId, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { ITEM_NAME_MAX_LENGTH } from '../../api/fridgeItemsTypes';
import type { ProductSuggestion } from '../../api/productsTypes';
import ProductSearchOption from '../fridges/ProductSearchOption';
import { useProductSuggestions } from '../fridges/useProductSuggestions';

type ProductNameFieldProps = {
  fridgeId: string;
  label: string;
  value: string;
  error?: string | null;
  placeholder?: string;
  onChange: (value: string) => void;
  // A picked suggestion fills the category and the unit too.
  onPick: (suggestion: ProductSuggestion) => void;
};

const NO_OPTION = -1;

// The name field of the add form, with names from the catalog and the
// fridge while typing (same suggestions as the fridge search, FC-307).
export default function ProductNameField({
  fridgeId,
  label,
  value,
  error,
  placeholder,
  onChange,
  onPick,
}: ProductNameFieldProps) {
  const { t } = useTranslation();
  const inputId = useId();
  const listId = useId();
  const errorId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(NO_OPTION);
  const { suggestions } = useProductSuggestions(fridgeId, value);
  const isListShown = isOpen && value.trim().length > 0 && suggestions.length > 0;

  function pick(suggestion: ProductSuggestion) {
    onPick(suggestion);
    setIsOpen(false);
    setActiveIndex(NO_OPTION);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((index) => (index + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp' && suggestions.length > 0) {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
    } else if (event.key === 'Escape' && isListShown) {
      event.stopPropagation();
      setIsOpen(false);
    } else if (event.key === 'Enter' && isListShown && activeIndex >= 0) {
      event.preventDefault();
      pick(suggestions[activeIndex]);
    }
  }

  return (
    <div className="fc-field fc-namefield">
      <label htmlFor={inputId} className="fc-field__label">
        {label}
      </label>
      <input
        id={inputId}
        className="fc-input fc-input--md"
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={isListShown}
        aria-controls={listId}
        aria-activedescendant={
          isListShown && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined
        }
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        maxLength={ITEM_NAME_MAX_LENGTH}
        placeholder={placeholder}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setIsOpen(true);
          setActiveIndex(NO_OPTION);
        }}
        onKeyDown={handleKeyDown}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label={t('fridge.form.suggestions')}
        className="fc-list fc-namefield__list"
        hidden={!isListShown}
      >
        {isListShown &&
          suggestions.map((suggestion, index) => (
            <ProductSearchOption
              key={`${suggestion.source}-${suggestion.name}-${suggestion.unit}`}
              id={`${listId}-${index}`}
              suggestion={suggestion}
              isActive={index === activeIndex}
              onSelect={() => pick(suggestion)}
              onHover={() => setActiveIndex(index)}
            />
          ))}
      </ul>
      {error && (
        <p id={errorId} className="fc-field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
