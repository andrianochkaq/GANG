import { useTranslation } from 'react-i18next';

import type { Fridge } from '../../api/fridgesTypes';
import type { FridgeMember } from '../../api/membersTypes';
import { formatMemberDate } from './membersFormat';
import { useApproveRequest, useRejectRequest } from './useMembers';

type MembersSectionRequestsProps = {
  fridge: Fridge;
  requests: FridgeMember[];
};

// People who followed the user's link and wait for an answer.
export default function MembersSectionRequests({
  fridge,
  requests,
}: MembersSectionRequestsProps) {
  const { t } = useTranslation();
  const approve = useApproveRequest(fridge.id);
  const reject = useRejectRequest(fridge.id);
  const hasFailed = approve.isError || reject.isError;

  return (
    <section className="fc-card" aria-labelledby="members-requests-title">
      <div className="fc-card__head">
        <h2 id="members-requests-title" className="fc-card__title">
          {t('members.requests.title', { count: requests.length })}
        </h2>
      </div>
      {requests.map((request) => (
        <div key={request.id} className="fc-field">
          <span className="fc-listrow__title">{request.name}</span>
          <span className="fc-listrow__meta">
            {t('members.requests.sent', { date: formatMemberDate(request.joinedAt) })}
          </span>
          <div className="fc-inputrow">
            <button
              type="button"
              className="fc-btn fc-btn--secondary fc-btn--md"
              aria-label={t('members.requests.approveFor', { name: request.name })}
              onClick={() => approve.mutate(request.id)}
            >
              {t('members.requests.approve')}
            </button>
            <button
              type="button"
              className="fc-btn fc-btn--plain fc-btn--md"
              aria-label={t('members.requests.rejectFor', { name: request.name })}
              onClick={() => reject.mutate(request.id)}
            >
              {t('members.requests.reject')}
            </button>
          </div>
        </div>
      ))}
      {hasFailed ? (
        <p className="fc-field__error" role="alert">
          {t('members.requests.error')}
        </p>
      ) : null}
    </section>
  );
}
