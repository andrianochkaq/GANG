import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import { shoppingListsApi } from '../../api/shoppingLists';
import type { NewShoppingItem } from '../../api/shoppingListsTypes';
import { quantityText } from '../fridge/productFormat';
import { shoppingListsKey } from '../home/useShoppingLists';
import { useModalFocus } from '../shopping/useModalFocus';
import { fridgeQueryKey } from '../fridges/useFridges';

type AddMissingSheetProps = {
  fridgeId: string;
  items: NewShoppingItem[];
  onDone: (listName: string) => void;
  onClose: () => void;
};

const NEW_LIST = 'new';

// "Add the missing items to a shopping list": shows exactly what will be added (the
// missing ingredients only) and lets the person pick the list, or start one.
export default function AddMissingSheet({
  fridgeId,
  items,
  onDone,
  onClose,
}: AddMissingSheetProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const dialogRef = useRef<HTMLFormElement>(null);
  const lists = useQuery({
    queryKey: shoppingListsKey(fridgeId),
    queryFn: () => shoppingListsApi.listLists(fridgeId),
  });
  const active = (lists.data ?? []).filter((list) => !list.isArchived);
  const [picked, setPicked] = useState<string | null>(null);
  const choice = picked ?? active[0]?.id ?? NEW_LIST;
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useModalFocus(dialogRef, onClose);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    setError(null);
    try {
      let listId = choice;
      let listName = active.find((list) => list.id === choice)?.name ?? '';
      if (choice === NEW_LIST) {
        listName = t('chef.missing.newListName');
        const created = await shoppingListsApi.createList(fridgeId, {
          name: listName,
          start: 'empty',
        });
        listId = created.id;
      }
      for (const item of items) {
        await shoppingListsApi.addItem(fridgeId, listId, item);
      }
      void queryClient.invalidateQueries({ queryKey: shoppingListsKey(fridgeId) });
      void queryClient.invalidateQueries({ queryKey: fridgeQueryKey(fridgeId, 'shopping-list') });
      onDone(listName);
    } catch (failure) {
      const message = getAuthErrorMessageKey(failure);
      setError(t(message.key, { detail: message.detail }));
      setIsSaving(false);
    }
  }

  return (
    <div className="fc-modal">
      <div className="fc-modal__scrim" aria-hidden="true" onClick={onClose} />
      <form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="missing-title"
        className="fc-modal__sheet"
        onSubmit={handleSubmit}
      >
        <span className="fc-modal__handle" aria-hidden="true" />
        <h2 id="missing-title" className="fc-modal__title">
          {t('chef.missing.title')}
        </h2>
        <ul className="fc-chefmissing__items">
          {items.map((item) => (
            <li key={item.name}>
              <span>{item.name}</span>
              <span className="fc-chefmissing__qty">{quantityText(t, item)}</span>
            </li>
          ))}
        </ul>

        <fieldset className="fc-field fc-fieldset">
          <legend className="fc-field__label">{t('chef.missing.listLabel')}</legend>
          {lists.isPending && <p className="fc-modal__text">{t('fridge.loading')}</p>}
          <div className="fc-chefmissing__lists">
            {active.map((list) => (
              <label key={list.id} className="fc-chefmissing__list">
                <input
                  type="radio"
                  name="shopping-list"
                  className="fc-check"
                  checked={choice === list.id}
                  onChange={() => setPicked(list.id)}
                />
                {list.name}
              </label>
            ))}
            {!lists.isPending && (
              <label className="fc-chefmissing__list">
                <input
                  type="radio"
                  name="shopping-list"
                  className="fc-check"
                  checked={choice === NEW_LIST}
                  onChange={() => setPicked(NEW_LIST)}
                />
                {t('chef.missing.newList', { name: t('chef.missing.newListName') })}
              </label>
            )}
          </div>
        </fieldset>

        {error && (
          <p className="fc-field__error" role="alert">
            {error}
          </p>
        )}
        <div className="fc-modal__actions">
          <button type="button" className="fc-btn fc-btn--neutral" onClick={onClose}>
            {t('fridge.cancel')}
          </button>
          <button
            type="submit"
            className="fc-btn fc-btn--primary"
            disabled={isSaving || lists.isPending}
          >
            {t('chef.missing.submit')}
          </button>
        </div>
      </form>
    </div>
  );
}
