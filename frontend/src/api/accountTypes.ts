import type { Profile } from './profileTypes';

export type LoginMethod = 'email' | 'phone' | 'telegram';

// The contact belongs to another account. The token agrees to merge it
// (POST /api/me/merge/); it is valid for expiresInSeconds.
export type MergeOffer = {
  mergeToken: string;
  expiresInSeconds: number;
};

export type LinkResult =
  | { status: 'linked'; profile: Profile }
  | { status: 'merge_required'; offer: MergeOffer };

export type TelegramLinkRequest = {
  token: string;
  deepLink: string;
  pollIntervalMs: number;
};

export type TelegramLinkStatus =
  | { status: 'pending' }
  | { status: 'expired' }
  | LinkResult;

// One contract for the real backend (FC-611) and the mock used with
// VITE_AUTH_MOCK=true. Screens only talk to this interface.
export interface AccountApi {
  requestEmailLinkCode(email: string, password: string): Promise<void>;
  linkEmail(email: string, password: string, code: string): Promise<LinkResult>;
  requestPhoneLinkCode(phone: string): Promise<void>;
  linkPhone(phone: string, code: string): Promise<LinkResult>;
  startTelegramLink(): Promise<TelegramLinkRequest>;
  getTelegramLinkStatus(token: string): Promise<TelegramLinkStatus>;
  removeLoginMethod(method: LoginMethod): Promise<Profile>;
  // The password is only needed for a merged email login that has none yet.
  mergeAccounts(mergeToken: string, password?: string): Promise<Profile>;
}
