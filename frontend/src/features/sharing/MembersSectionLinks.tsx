import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Fridge } from '../../api/fridgesTypes';
import type { FridgeInvite } from '../../api/membersTypes';
import NavIcon from '../../components/layout/NavIcon';
import { formatMemberDate } from './membersFormat';
import { useInvites, useRevokeInvite } from './useMembers';

const COPIED_MESSAGE_MS = 2000;

type MembersSectionLinksProps = {
  fridge: Fridge;
};

// Working invitation links: copy, send, or cancel each one. Cancelling
// removes the link from the list at once.
export default function MembersSectionLinks({ fridge }: MembersSectionLinksProps) {
  const { t } = useTranslation();
  const invitesQuery = useInvites(fridge.id);
  const revoke = useRevokeInvite(fridge.id);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [hasCopyFailed, setHasCopyFailed] = useState(false);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function handleCopy(invite: FridgeInvite) {
    try {
      await navigator.clipboard.writeText(invite.url);
      setHasCopyFailed(false);
      setCopiedId(invite.id);
      window.setTimeout(() => setCopiedId(null), COPIED_MESSAGE_MS);
    } catch {
      setHasCopyFailed(true);
    }
  }

  async function handleShare(invite: FridgeInvite) {
    try {
      await navigator.share({
        title: t('members.links.shareTitle', { fridge: fridge.name }),
        text: t('members.links.shareText', { fridge: fridge.name }),
        url: invite.url,
      });
    } catch {
      // The person closed the share sheet: nothing to report.
    }
  }

  function buildTelegramUrl(invite: FridgeInvite): string {
    const text = t('members.links.shareText', { fridge: fridge.name });
    const url = encodeURIComponent(invite.url);
    return `https://t.me/share/url?url=${url}&text=${encodeURIComponent(text)}`;
  }

  if (invitesQuery.isError) {
    return (
      <section className="fc-card">
        <p className="fc-field__error" role="alert">
          {t('members.links.loadError')}
        </p>
      </section>
    );
  }
  const invites = invitesQuery.data ?? [];
  if (invites.length === 0) {
    return null;
  }

  return (
    <section className="fc-card" aria-labelledby="members-links-title">
      <div className="fc-card__head">
        <h2 id="members-links-title" className="fc-card__title">
          {t('members.links.title')}
        </h2>
      </div>
      {invites.map((invite) => (
        <div key={invite.id} className="fc-field">
          <div className="fc-listrow">
            <span className="fc-listrow__main">
              <span className="fc-listrow__title">
                {t('members.links.linkBy', { name: invite.createdByName })}
              </span>
              <span className="fc-listrow__meta">
                {[
                  t('members.links.used', { used: invite.useCount, max: invite.maxUses }),
                  invite.expiresAt
                    ? t('members.links.until', { date: formatMemberDate(invite.expiresAt) })
                    : t('members.links.noExpiry'),
                ].join(' · ')}
              </span>
              <span className="fc-listrow__meta" style={{ overflowWrap: 'anywhere' }}>
                {invite.url}
              </span>
            </span>
            <button
              type="button"
              className="fc-iconbtn fc-iconbtn--danger"
              aria-label={t('members.links.cancel')}
              onClick={() => revoke.mutate(invite.id)}
            >
              <NavIcon name="trash" />
            </button>
          </div>
          <div className="fc-inputrow">
            <button
              type="button"
              className="fc-btn fc-btn--tonal fc-btn--sm"
              onClick={() => void handleCopy(invite)}
            >
              {copiedId === invite.id ? t('members.links.copied') : t('members.links.copy')}
            </button>
            {canShare ? (
              <button
                type="button"
                className="fc-btn fc-btn--tonal fc-btn--sm"
                onClick={() => void handleShare(invite)}
              >
                {t('members.links.share')}
              </button>
            ) : null}
            <a
              className="fc-btn fc-btn--tonal fc-btn--sm"
              href={buildTelegramUrl(invite)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('members.links.telegram')}
            </a>
          </div>
        </div>
      ))}
      <span className="fc-sr" role="status">
        {copiedId ? t('members.links.copied') : ''}
      </span>
      {hasCopyFailed ? (
        <p className="fc-field__error" role="alert">
          {t('members.links.copyError')}
        </p>
      ) : null}
      {revoke.isError ? (
        <p className="fc-field__error" role="alert">
          {t('members.links.cancelError')}
        </p>
      ) : null}
    </section>
  );
}
