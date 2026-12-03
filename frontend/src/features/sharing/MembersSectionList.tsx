import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Fridge } from '../../api/fridgesTypes';
import type { FridgeMember } from '../../api/membersTypes';
import NavIcon from '../../components/layout/NavIcon';
import ConfirmDialog from '../fridge/ConfirmDialog';
import { formatMemberDate } from './membersFormat';
import { useRemoveMember } from './useMembers';

type MembersSectionListProps = {
  fridge: Fridge;
  members: FridgeMember[];
  isOwner: boolean;
};

// The people in the fridge. The owner can remove anyone but themselves.
export default function MembersSectionList({ fridge, members, isOwner }: MembersSectionListProps) {
  const { t } = useTranslation();
  const removeMember = useRemoveMember(fridge.id);
  const [memberToRemove, setMemberToRemove] = useState<FridgeMember | null>(null);

  function handleConfirmRemove() {
    if (memberToRemove) {
      removeMember.mutate(memberToRemove.id);
    }
    setMemberToRemove(null);
  }

  function handleCancelRemove() {
    setMemberToRemove(null);
  }

  return (
    <section className="fc-card" aria-labelledby="members-list-title">
      <div className="fc-card__head">
        <h2 id="members-list-title" className="fc-card__title">
          {t('members.list.title', { count: members.length })}
        </h2>
      </div>
      {members.map((member) => (
        <div key={member.id} className="fc-listrow">
          <span className="fc-listrow__main">
            <span className="fc-listrow__title">{member.name}</span>
            <span className="fc-listrow__meta">
              {t('members.list.since', { date: formatMemberDate(member.joinedAt) })}
            </span>
          </span>
          {member.isYou ? (
            <span className="fc-badge fc-badge--soft">{t('members.list.you')}</span>
          ) : null}
          {member.role === 'owner' ? (
            <span className="fc-badge fc-badge--soft">{t('members.list.owner')}</span>
          ) : null}
          {isOwner && !member.isYou && member.role !== 'owner' ? (
            <button
              type="button"
              className="fc-iconbtn fc-iconbtn--ghost"
              aria-label={t('members.list.actionsFor', { name: member.name })}
              onClick={() => setMemberToRemove(member)}
            >
              <NavIcon name="more" />
            </button>
          ) : null}
        </div>
      ))}
      {removeMember.isError ? (
        <p className="fc-field__error" role="alert">
          {t('members.list.removeError')}
        </p>
      ) : null}
      {memberToRemove ? (
        <ConfirmDialog
          title={t('members.list.removeTitle', { name: memberToRemove.name })}
          text={t('members.list.removeText', { fridge: fridge.name })}
          confirmLabel={t('members.list.remove')}
          onConfirm={handleConfirmRemove}
          onCancel={handleCancelRemove}
        />
      ) : null}
    </section>
  );
}
