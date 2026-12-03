import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import type { Fridge } from '../../api/fridgesTypes';
import type { FridgeMember } from '../../api/membersTypes';
import { APP_PATHS } from '../../routes/paths';
import ConfirmDialog from '../fridge/ConfirmDialog';
import { findNextOwner } from './membersFormat';
import { useDeleteFridge, useLeaveFridge } from './useMembers';

type ExitKind = 'leave' | 'delete';

type MembersSectionLeaveProps = {
  fridge: Fridge;
  members: FridgeMember[];
  isOwner: boolean;
};

// Leaving, and for the owner deleting. Before the owner confirms, the
// dialog says who becomes the new owner, or that nobody is left and the
// fridge goes away with its products.
export default function MembersSectionLeave({
  fridge,
  members,
  isOwner,
}: MembersSectionLeaveProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const leaveFridge = useLeaveFridge(fridge.id);
  const deleteFridge = useDeleteFridge(fridge.id);
  const [pendingExit, setPendingExit] = useState<ExitKind | null>(null);
  const nextOwner = isOwner ? findNextOwner(members) : undefined;
  const hasFailed = leaveFridge.isError || deleteFridge.isError;

  function buildDialogText(kind: ExitKind): string {
    if (!isOwner) {
      return t('members.leave.textMember', { fridge: fridge.name });
    }
    if (nextOwner) {
      const key =
        kind === 'leave' ? 'members.leave.textOwnerLeave' : 'members.leave.textOwnerDelete';
      return t(key, { fridge: fridge.name, name: nextOwner.name });
    }
    return t('members.leave.textAlone', { fridge: fridge.name });
  }

  function handleConfirm() {
    const kind = pendingExit;
    setPendingExit(null);
    if (!kind) {
      return;
    }
    const mutation = kind === 'leave' ? leaveFridge : deleteFridge;
    mutation.mutate(undefined, {
      onSuccess: () => navigate(APP_PATHS.profile),
    });
  }

  function handleCancel() {
    setPendingExit(null);
  }

  const dialogKind = pendingExit;
  const isDeleting = dialogKind === 'delete' || (dialogKind === 'leave' && isOwner && !nextOwner);

  return (
    <section className="fc-card" aria-label={t('members.leave.sectionLabel')}>
      {hasFailed ? (
        <p className="fc-field__error" role="alert">
          {t('members.leave.error')}
        </p>
      ) : null}
      <button
        type="button"
        className="fc-btn fc-btn--danger fc-btn--block"
        onClick={() => setPendingExit('leave')}
      >
        {t('members.leave.leave')}
      </button>
      {isOwner ? (
        <button
          type="button"
          className="fc-btn fc-btn--danger fc-btn--block"
          onClick={() => setPendingExit('delete')}
        >
          {t('members.leave.delete')}
        </button>
      ) : null}
      {dialogKind ? (
        <ConfirmDialog
          title={t(isDeleting ? 'members.leave.titleDelete' : 'members.leave.titleLeave')}
          text={buildDialogText(dialogKind)}
          confirmLabel={t(
            isDeleting ? 'members.leave.confirmDelete' : 'members.leave.confirmLeave',
          )}
          onConfirm={handleConfirm}
          onCancel={handleCancel}
        />
      ) : null}
    </section>
  );
}
