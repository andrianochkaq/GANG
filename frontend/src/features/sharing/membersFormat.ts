import type { FridgeMember } from '../../api/membersTypes';

const DATE_FORMAT = new Intl.DateTimeFormat('uk-UA', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

// The date as day, month name and year in Ukrainian; an unreadable value gives an empty string.
export function formatMemberDate(isoDate: string): string {
  const date = new Date(isoDate);
  return Number.isNaN(date.getTime()) ? '' : DATE_FORMAT.format(date);
}

// The member who becomes the owner when the current owner leaves: the
// longest-standing active member, the same rule as on the backend.
export function findNextOwner(members: readonly FridgeMember[]): FridgeMember | undefined {
  return members
    .filter((member) => member.status === 'active' && !member.isYou)
    .sort((first, second) => {
      const byDate = new Date(first.joinedAt).getTime() - new Date(second.joinedAt).getTime();
      return byDate !== 0 ? byDate : first.id.localeCompare(second.id);
    })[0];
}

export function splitMembers(members: readonly FridgeMember[]) {
  return {
    active: members.filter((member) => member.status === 'active'),
    requests: members.filter((member) => member.status === 'pending'),
  };
}
