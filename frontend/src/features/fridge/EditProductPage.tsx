import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { getAuthErrorMessageKey } from '../../api/authErrors';
import type { FridgeItem, FridgeItemPatch } from '../../api/fridgeItemsTypes';
import { MAX_ITEM_QUANTITY } from '../../api/fridgeItemsTypes';
import NavIcon from '../../components/layout/NavIcon';
import { APP_PATHS } from '../../routes/paths';
import { useCurrentFridge } from '../fridges/useFridges';
import { useProfile } from '../onboarding/useProfile';
import { isChangedAfterAdding, whenText, whoText } from './activityFormat';
import ConfirmDialog from './ConfirmDialog';
import type { FridgeLocationState } from './FridgePage';
import { CATEGORIES, categoryName, categoryPalette, expiryOf, stepFor } from './productFormat';
import { parseQuantity, quantityInputText } from './quantityInput';
import { useDeleteItem, useFridgeItems, useUpdateItem } from './useFridgeItems';

// The edit product screen (boards Edit, DEdit). Opened from a product's name.
export default function EditProductPage() {
  const { t } = useTranslation();
  const { itemId } = useParams();
  const fridge = useCurrentFridge();
  // Shared: polls, so an item another member removed shows as gone here.
  const itemsQuery = useFridgeItems(fridge?.id, { isShared: (fridge?.memberCount ?? 1) > 1 });
  const item = itemsQuery.data?.find((row) => row.id === itemId);

  return (
    <section className="fc-subscreen" aria-labelledby="edit-title">
      <header className="fc-subscreen__head">
        <Link to={APP_PATHS.fridge} className="fc-iconbtn" aria-label={t('fridge.backToFridge')}>
          <NavIcon name="back" />
        </Link>
        <div className="fc-subscreen__heading">
          <h1 id="edit-title" className="fc-subscreen__title">
            {t('fridge.edit.title')}
          </h1>
          <p className="fc-subscreen__meta">{t('fridge.edit.subtitle')}</p>
        </div>
      </header>

      {(itemsQuery.isPending || !fridge) && (
        <p className="fc-fridge__status">{t('fridge.loading')}</p>
      )}
      {itemsQuery.isError && (
        <p className="fc-fridge__status" role="alert">
          {t('fridge.loadError')}
        </p>
      )}
      {itemsQuery.isSuccess && !item && (
        <div className="fc-fridge__status" role="alert">
          <p>{t('fridge.edit.gone')}</p>
          <Link to={APP_PATHS.fridge} className="fc-btn fc-btn--sm fc-btn--secondary">
            {t('fridge.backToFridge')}
          </Link>
        </div>
      )}
      {fridge && item && <EditForm key={item.id} fridgeId={fridge.id} item={item} />}
    </section>
  );
}

function EditForm({ fridgeId, item }: { fridgeId: string; item: FridgeItem }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const profile = useProfile().data;
  const updateItem = useUpdateItem(fridgeId);
  const deleteItem = useDeleteItem(fridgeId);
  const nameId = useId();
  const categoryId = useId();
  const quantityId = useId();
  const dateId = useId();
  const [name, setName] = useState(item.name);
  const [category, setCategory] = useState(item.category);
  const [quantity, setQuantity] = useState(quantityInputText(item.quantity));
  const [expiresAt, setExpiresAt] = useState(item.expiresAt ?? '');
  const [errors, setErrors] = useState<{ name?: string; quantity?: string }>({});
  const [isAsking, setIsAsking] = useState(false);

  const expiry = expiryOf(t, item.expiresAt);
  const step = stepFor(item.unit);
  const addedOn = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long' }).format(
    new Date(item.createdAt),
  );
  // Who added it and when (boards Edit, DEdit: the name and the day).
  const addedBy =
    profile?.id && item.addedBy === profile.id
      ? t('fridge.edit.addedByYou', { date: addedOn })
      : item.addedBy || item.addedByName
        ? t('fridge.edit.addedByMember', {
            name: whoText(t, item.addedBy, item.addedByName, profile?.id),
            date: addedOn,
          })
        : t('fridge.edit.added', { date: addedOn });
  // And who changed the quantity last, when that came later (FC-707).
  const changedBy =
    isChangedAfterAdding(item) && item.lastChangedAt
      ? t('fridge.edit.changedBy', {
          name: whoText(t, item.lastChangedBy, item.lastChangedByName, profile?.id),
          when: whenText(t, item.lastChangedAt, i18n.language),
        })
      : null;

  function stepQuantity(delta: number) {
    const current = parseQuantity(quantity) ?? 0;
    const next = Math.min(
      Math.max(Math.round((current + delta) * 1000) / 1000, 0),
      MAX_ITEM_QUANTITY,
    );
    setQuantity(quantityInputText(next));
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    const amount = parseQuantity(quantity);
    const nextErrors = {
      name: trimmed ? undefined : t('fridge.form.nameRequired'),
      quantity: amount === null ? t('fridge.form.quantityInvalid') : undefined,
    };
    setErrors(nextErrors);
    if (nextErrors.name || nextErrors.quantity || amount === null) {
      return;
    }
    // Only what changed, so the history records a quantity change only when there is one.
    const patch: FridgeItemPatch = {};
    if (trimmed !== item.name) patch.name = trimmed;
    if (category !== item.category) patch.category = category;
    if (amount !== item.quantity) patch.quantity = amount;
    if ((expiresAt || null) !== item.expiresAt) patch.expiresAt = expiresAt || null;
    if (Object.keys(patch).length === 0) {
      navigate(APP_PATHS.fridge);
      return;
    }
    updateItem.mutate({ itemId: item.id, patch }, { onSuccess: () => navigate(APP_PATHS.fridge) });
  }

  function remove() {
    setIsAsking(false);
    // The item leaves the list at once, which unmounts this form; so go to
    // the fridge now and let the delete finish there. A refused delete puts
    // the item back in the list (useDeleteItem rolls back).
    deleteItem.mutate(item);
    const state: FridgeLocationState = { removed: item };
    navigate(APP_PATHS.fridge, { state });
  }

  const failure = updateItem.error ?? deleteItem.error;
  const serverError = failure ? getAuthErrorMessageKey(failure) : null;

  return (
    <div className="fc-edit">
      <div className="fc-edit__summary">
        <p className="fc-edit__name">{item.name}</p>
        <div className="fc-chips">
          <span className={`fc-badge fc-badge--cat fc-chip--${categoryPalette(item.category)}`}>
            {categoryName(t, item.category)}
          </span>
          {expiry && (
            <span className={`fc-badge fc-badge--${expiry.level}`}>
              {t('fridge.edit.useBy', { when: expiry.label })}
            </span>
          )}
        </div>
        <p className="fc-edit__meta">{addedBy}</p>
        {changedBy && <p className="fc-edit__meta">{changedBy}</p>}
        <Link
          to={APP_PATHS.chef}
          state={{ prompt: t('fridge.edit.cookPrompt', { name: item.name }) }}
          className="fc-edit__chef"
        >
          {t('fridge.edit.cook', { name: item.name })}
        </Link>
      </div>

      <form className="fc-formcard fc-edit__form" onSubmit={handleSubmit} noValidate>
        <div className="fc-edit__grid">
          <div className="fc-field">
            <label htmlFor={nameId} className="fc-field__label">
              {t('fridge.form.name')}
            </label>
            <input
              id={nameId}
              className="fc-input fc-input--md"
              value={name}
              maxLength={120}
              aria-invalid={errors.name ? true : undefined}
              onChange={(event) => setName(event.target.value)}
            />
            {errors.name && (
              <p className="fc-field__error" role="alert">
                {errors.name}
              </p>
            )}
          </div>

          <div className="fc-field">
            <label htmlFor={categoryId} className="fc-field__label">
              {t('fridge.form.category')}
            </label>
            <select
              id={categoryId}
              className="fc-select"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              {CATEGORIES.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {categoryName(t, option.slug)}
                </option>
              ))}
            </select>
          </div>

          <div className="fc-field">
            <label htmlFor={quantityId} className="fc-field__label">
              {t('fridge.form.quantityIn', { unit: t(`fridge.units.${item.unit}`) })}
            </label>
            <div className="fc-inputrow">
              <button
                type="button"
                className="fc-stepbtn fc-stepbtn--lg"
                aria-label={t('fridge.edit.decreaseBy', {
                  step: `${step} ${t(`fridge.units.${item.unit}`)}`,
                })}
                onClick={() => stepQuantity(-step)}
              >
                <NavIcon name="minus" />
              </button>
              <input
                id={quantityId}
                className="fc-input fc-input--md fc-input--center"
                inputMode="decimal"
                value={quantity}
                aria-invalid={errors.quantity ? true : undefined}
                onChange={(event) => setQuantity(event.target.value)}
              />
              <button
                type="button"
                className="fc-stepbtn fc-stepbtn--lg"
                aria-label={t('fridge.edit.increaseBy', {
                  step: `${step} ${t(`fridge.units.${item.unit}`)}`,
                })}
                onClick={() => stepQuantity(step)}
              >
                <NavIcon name="plus" />
              </button>
            </div>
            {errors.quantity && (
              <p className="fc-field__error" role="alert">
                {errors.quantity}
              </p>
            )}
          </div>

          <div className="fc-field">
            <label htmlFor={dateId} className="fc-field__label">
              {t('fridge.form.expiry')}
            </label>
            <input
              id={dateId}
              type="date"
              className="fc-input fc-input--md"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
            />
          </div>
        </div>

        {serverError && (
          <p className="fc-field__error" role="alert">
            {t(serverError.key, { detail: serverError.detail })}
          </p>
        )}

        <div className="fc-edit__actions">
          <button
            type="button"
            className="fc-btn fc-btn--text fc-edit__delete"
            onClick={() => setIsAsking(true)}
            disabled={deleteItem.isPending}
          >
            <NavIcon name="trash" />
            {t('fridge.edit.delete')}
          </button>
          <div className="fc-edit__save">
            <Link to={APP_PATHS.fridge} className="fc-btn fc-btn--neutral fc-edit__cancel">
              {t('fridge.cancel')}
            </Link>
            <button
              type="submit"
              className="fc-btn fc-btn--primary"
              disabled={updateItem.isPending}
            >
              {t('fridge.edit.save')}
            </button>
          </div>
        </div>
      </form>

      {isAsking && (
        <ConfirmDialog
          title={t('fridge.confirmDelete.title', { name: item.name })}
          text={t('fridge.confirmDelete.text')}
          confirmLabel={t('fridge.confirmDelete.confirm')}
          onConfirm={remove}
          onCancel={() => setIsAsking(false)}
        />
      )}
    </div>
  );
}
