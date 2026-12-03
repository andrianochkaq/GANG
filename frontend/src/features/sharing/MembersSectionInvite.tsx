import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { Fridge } from '../../api/fridgesTypes';
import { INVITE_MAX_USES_LIMIT } from '../../api/membersTypes';
import { useCreateInvite } from './useMembers';

const DEFAULT_MAX_USES = 2;
const MAX_USES_OPTIONS = Array.from({ length: INVITE_MAX_USES_LIMIT }, (_, index) => index + 1);

type MembersSectionInviteProps = {
  fridge: Fridge;
};

// A new link for the chosen number of people. This is the screen's one
// accent action. The new link shows up in the list of working links.
export default function MembersSectionInvite({ fridge }: MembersSectionInviteProps) {
  const { t } = useTranslation();
  const [maxUses, setMaxUses] = useState(DEFAULT_MAX_USES);
  const createInvite = useCreateInvite(fridge.id);

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    setMaxUses(Number(event.target.value));
  }

  function handleCreate() {
    createInvite.mutate(maxUses);
  }

  return (
    <section className="fc-card" aria-labelledby="members-invite-title">
      <div className="fc-card__head">
        <h2 id="members-invite-title" className="fc-card__title">
          {t('members.invite.title')}
        </h2>
      </div>
      <div className="fc-field">
        <label className="fc-field__label" htmlFor="members-invite-uses">
          {t('members.invite.usesLabel')}
        </label>
        <select
          id="members-invite-uses"
          className="fc-select"
          value={maxUses}
          onChange={handleChange}
        >
          {MAX_USES_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <span className="fc-field__hint">{t('members.invite.usesHint', { count: maxUses })}</span>
      </div>
      {createInvite.isError ? (
        <p className="fc-field__error" role="alert">
          {t('members.invite.error')}
        </p>
      ) : null}
      <button
        type="button"
        className="fc-btn fc-btn--primary fc-btn--block"
        disabled={createInvite.isPending}
        onClick={handleCreate}
      >
        {t('members.invite.create')}
      </button>
    </section>
  );
}
