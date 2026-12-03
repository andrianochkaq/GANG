import { useTranslation } from 'react-i18next';

import type { Fridge } from '../../api/fridgesTypes';
import MembersSectionInvite from './MembersSectionInvite';
import MembersSectionLeave from './MembersSectionLeave';
import MembersSectionLinks from './MembersSectionLinks';
import MembersSectionList from './MembersSectionList';
import MembersSectionRequests from './MembersSectionRequests';
import { splitMembers } from './membersFormat';
import { useMembers } from './useMembers';

type MembersSectionProps = {
  fridge: Fridge;
};

// Everything about who uses the fridge: requests, a new link, working
// links, people, and leaving.
export default function MembersSection({ fridge }: MembersSectionProps) {
  const { t } = useTranslation();
  const membersQuery = useMembers(fridge.id);

  if (membersQuery.isPending) {
    return (
      <>
        <div className="fc-skeleton fc-skeleton--row" />
        <div className="fc-skeleton" />
      </>
    );
  }
  if (membersQuery.isError) {
    return (
      <section className="fc-card">
        <p className="fc-field__error" role="alert">
          {t('members.loadError')}
        </p>
        <button
          type="button"
          className="fc-btn fc-btn--secondary fc-btn--md"
          onClick={() => void membersQuery.refetch()}
        >
          {t('members.retry')}
        </button>
      </section>
    );
  }

  const isOwner = fridge.role === 'owner';
  const { active, requests } = splitMembers(membersQuery.data);

  return (
    <>
      <p className="fc-screen__text">{t('members.intro', { fridge: fridge.name })}</p>
      {requests.length > 0 ? <MembersSectionRequests fridge={fridge} requests={requests} /> : null}
      <MembersSectionInvite fridge={fridge} />
      <MembersSectionLinks fridge={fridge} />
      <MembersSectionList fridge={fridge} members={active} isOwner={isOwner} />
      <MembersSectionLeave fridge={fridge} members={active} isOwner={isOwner} />
    </>
  );
}
