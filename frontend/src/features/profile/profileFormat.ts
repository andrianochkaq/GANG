import type { Profile } from '../../api/profileTypes';

// The name the header shows: nickname or name, else the email, else nothing.
export function getProfileDisplayName(profile: Profile): string {
  return profile.name || profile.nickname || profile.email || '';
}

// One or two capital letters for the avatar; empty when there is no name.
export function getProfileInitials(displayName: string): string {
  const words = displayName
    .split('@')[0]
    .split(/[\s._-]+/)
    .filter((word) => word.length > 0);
  return words
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase('uk'))
    .join('');
}
