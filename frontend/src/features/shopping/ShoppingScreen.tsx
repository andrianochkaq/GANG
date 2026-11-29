import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { NewShoppingList } from '../../api/shoppingListsTypes';
import NavIcon from '../../components/layout/NavIcon';
import ConfirmDialog from '../fridge/ConfirmDialog';
import NewShoppingListSheet from './NewShoppingListSheet';
import RenameShoppingListDialog from './RenameShoppingListDialog';
import ShoppingHeader, { SHOPPING_TITLE_ID } from './ShoppingHeader';
import ShoppingListBody from './ShoppingListBody';
import ShoppingListMenu from './ShoppingListMenu';
import ShoppingListTabs from './ShoppingListTabs';
import { errorText, pickCurrentList } from './shoppingFormat';
import {
  useCreateShoppingList,
  useLiveShoppingLists,
  useUpdateShoppingList,
} from './useShoppingList';

type ShoppingScreenProps = {
  fridgeId: string;
  fridgeName: string;
};

type OpenDialog = 'new' | 'menu' | 'rename' | 'delete' | null;

// The lists of one fridge: tabs with the «new» tab, the open list, and the
// short tasks (new list, rename, delete) as sheets over it.
export default function ShoppingScreen({ fridgeId, fridgeName }: ShoppingScreenProps) {
  const { t } = useTranslation();
  const listsQuery = useLiveShoppingLists(fridgeId);
  const createList = useCreateShoppingList(fridgeId);
  const updateList = useUpdateShoppingList(fridgeId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openDialog, setOpenDialog] = useState<OpenDialog>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const lists = listsQuery.data ?? [];
  const current = pickCurrentList(lists, selectedId);
  const hasNoLists = listsQuery.isSuccess && !current;

  function closeDialog() {
    setOpenDialog(null);
    setDialogError(null);
  }

  function handleCreate(list: NewShoppingList) {
    setDialogError(null);
    createList.mutate(list, {
      onSuccess: (detail) => {
        setSelectedId(detail.id);
        closeDialog();
      },
      onError: (error) => setDialogError(errorText(t, error)),
    });
  }

  function handleRename(name: string) {
    if (!current) {
      return;
    }
    setDialogError(null);
    updateList.mutate(
      { listId: current.id, patch: { name } },
      {
        onSuccess: closeDialog,
        onError: (error) => setDialogError(errorText(t, error)),
      },
    );
  }

  // The backend keeps a deleted list as archived; it leaves the tabs.
  function handleDelete() {
    if (!current) {
      return;
    }
    setActionError(null);
    updateList.mutate(
      { listId: current.id, patch: { isArchived: true } },
      {
        onSuccess: () => setSelectedId(null),
        onError: (error) => setActionError(errorText(t, error)),
      },
    );
    closeDialog();
  }

  return (
    <section className="fc-subscreen fc-shopping" aria-labelledby={SHOPPING_TITLE_ID}>
      <ShoppingHeader
        subtitle={t('shopping.subtitle', { name: fridgeName })}
        action={
          current && (
            <button
              type="button"
              className="fc-iconbtn fc-iconbtn--ghost fc-shopping__more"
              aria-label={t('shopping.menu.open')}
              aria-haspopup="dialog"
              onClick={() => setOpenDialog('menu')}
            >
              <NavIcon name="more" />
            </button>
          )
        }
      />

      {listsQuery.isPending && <div className="fc-skeleton fc-skeleton--row" aria-hidden="true" />}
      {listsQuery.isPending && (
        <p className="fc-sr" role="status">
          {t('shopping.loading')}
        </p>
      )}
      {listsQuery.isError && (
        <p className="fc-fridge__status" role="alert">
          {t('shopping.loadError')}
        </p>
      )}

      {listsQuery.isSuccess && current && (
        <>
          <ShoppingListTabs
            lists={lists.filter((list) => !list.isArchived)}
            currentId={current.id}
            onSelect={setSelectedId}
            onNew={() => setOpenDialog('new')}
          />
          {actionError && (
            <p className="fc-field__error" role="alert">
              {actionError}
            </p>
          )}
          <ShoppingListBody key={current.id} fridgeId={fridgeId} list={current} />
        </>
      )}

      {hasNoLists && (
        <div className="fc-fridge__empty">
          <p className="fc-fridge__emptytitle">{t('shopping.empty.title')}</p>
          <p className="fc-fridge__meta">{t('shopping.empty.text')}</p>
          <button
            type="button"
            className="fc-btn fc-btn--primary fc-btn--block"
            onClick={() => setOpenDialog('new')}
          >
            {t('shopping.empty.action')}
          </button>
        </div>
      )}

      {openDialog === 'new' && (
        <NewShoppingListSheet
          lists={lists}
          isSaving={createList.isPending}
          errorMessage={dialogError}
          onSubmit={handleCreate}
          onClose={closeDialog}
        />
      )}
      {openDialog === 'menu' && current && (
        <ShoppingListMenu
          listName={current.name}
          onRename={() => setOpenDialog('rename')}
          onDelete={() => setOpenDialog('delete')}
          onClose={closeDialog}
        />
      )}
      {openDialog === 'rename' && current && (
        <RenameShoppingListDialog
          currentName={current.name}
          isSaving={updateList.isPending}
          errorMessage={dialogError}
          onSubmit={handleRename}
          onClose={closeDialog}
        />
      )}
      {openDialog === 'delete' && current && (
        <ConfirmDialog
          title={t('shopping.delete.title', { name: current.name })}
          text={t('shopping.delete.text')}
          confirmLabel={t('shopping.delete.confirm')}
          onConfirm={handleDelete}
          onCancel={closeDialog}
        />
      )}
    </section>
  );
}
