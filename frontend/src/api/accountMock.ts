import type {
  AccountApi,
  LinkResult,
  LoginMethod,
  MergeOffer,
  TelegramLinkStatus,
} from './accountTypes';
import {
  MOCK_CODE,
  MOCK_EXPIRED_CODE,
  MOCK_TAKEN_EMAIL,
  MOCK_TELEGRAM_POLLS_TO_CONFIRM,
} from './authMock';
import { AuthApiError } from './authErrors';
import { createMockProfileApi } from './profileMock';
import type { Profile, ProfilePatch } from './profileTypes';

// In-memory stand-in for the linking endpoints (FC-611), switched on with
// VITE_AUTH_MOCK=true. Fixed inputs trigger the other states:
// MOCK_TAKEN_EMAIL and MOCK_TAKEN_PHONE belong to "another account" and ask
// for a merge; MOCK_CODE is the right code, MOCK_EXPIRED_CODE an expired one.
export const MOCK_TAKEN_PHONE = '+380501112233';
const RESPONSE_DELAY_MS = 400;
const MERGE_TOKEN_TTL_SECONDS = 600;
const MOCK_POLL_INTERVAL_MS = 2000;

type PendingMerge = { method: LoginMethod; value: string; password?: string };

function wait(delayMs: number): Promise<void> {
  return delayMs > 0 ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve();
}

function checkCode(code: string): void {
  if (code === MOCK_EXPIRED_CODE) {
    throw new AuthApiError('code_expired', { status: 400 });
  }
  if (code !== MOCK_CODE) {
    throw new AuthApiError('code_invalid', { status: 400 });
  }
}

function hasMethod(profile: Profile, method: LoginMethod): boolean {
  if (method === 'email') {
    return Boolean(profile.email);
  }
  return method === 'phone' ? Boolean(profile.phone) : Boolean(profile.isTelegramLinked);
}

function countMethods(profile: Profile): number {
  return [profile.email, profile.phone, profile.isTelegramLinked].filter(Boolean).length;
}

// The profile fields that hold a linked method; undefined clears one.
function toContactPatch(method: LoginMethod, value: string | undefined): ProfilePatch {
  if (method === 'email') {
    return { email: value };
  }
  if (method === 'phone') {
    return { phone: value };
  }
  return { isTelegramLinked: value !== undefined };
}

function isLinked(profile: Profile, method: LoginMethod): boolean {
  if (method === 'email') {
    return Boolean(profile.email);
  }
  if (method === 'phone') {
    return Boolean(profile.phone);
  }
  return profile.isTelegramLinked === true;
}

export function createMockAccountApi(delayMs = RESPONSE_DELAY_MS): AccountApi {
  const profileApi = createMockProfileApi(0);
  const pendingMerges = new Map<string, PendingMerge>();
  const telegramPolls = new Map<string, number>();
  let tokenCounter = 0;

  function nextToken(prefix: string): string {
    tokenCounter += 1;
    return `${prefix}-${tokenCounter}`;
  }

  async function addContact(method: LoginMethod, value: string): Promise<Profile> {
    return profileApi.updateProfile(toContactPatch(method, value));
  }

  async function link(method: LoginMethod, value: string, password?: string): Promise<LinkResult> {
    const profile = await profileApi.getProfile();
    if (isLinked(profile, method)) {
      throw new AuthApiError('method_already_linked', { status: 409 });
    }
    const isTaken =
      (method === 'email' && value === MOCK_TAKEN_EMAIL) ||
      (method === 'phone' && value === MOCK_TAKEN_PHONE);
    if (isTaken) {
      const mergeToken = nextToken('merge');
      pendingMerges.set(mergeToken, { method, value, password });
      const offer: MergeOffer = { mergeToken, expiresInSeconds: MERGE_TOKEN_TTL_SECONDS };
      return { status: 'merge_required', offer };
    }
    return { status: 'linked', profile: await addContact(method, value) };
  }

  return {
    async requestEmailLinkCode() {
      await wait(delayMs);
    },
    async linkEmail(email, password, code) {
      await wait(delayMs);
      checkCode(code);
      return link('email', email, password);
    },
    async requestPhoneLinkCode() {
      await wait(delayMs);
    },
    async linkPhone(phone, code) {
      await wait(delayMs);
      checkCode(code);
      return link('phone', phone);
    },
    async startTelegramLink() {
      await wait(delayMs);
      const token = nextToken('telegram');
      telegramPolls.set(token, 0);
      return {
        token,
        deepLink: `https://t.me/freecook_mock_bot?start=${token}`,
        pollIntervalMs: MOCK_POLL_INTERVAL_MS,
      };
    },
    async getTelegramLinkStatus(token): Promise<TelegramLinkStatus> {
      await wait(delayMs);
      const polls = telegramPolls.get(token);
      if (polls === undefined) {
        return { status: 'expired' };
      }
      telegramPolls.set(token, polls + 1);
      if (polls + 1 < MOCK_TELEGRAM_POLLS_TO_CONFIRM) {
        return { status: 'pending' };
      }
      telegramPolls.delete(token);
      return link('telegram', token);
    },
    async removeLoginMethod(method) {
      await wait(delayMs);
      const profile = await profileApi.getProfile();
      if (!isLinked(profile, method)) {
        throw new AuthApiError('method_not_linked', { status: 404 });
      }
      if (countMethods(profile) <= 1) {
        throw new AuthApiError('last_login_method', { status: 409 });
      }
      return profileApi.updateProfile(toContactPatch(method, undefined));
    },
    async exportData() {
      await wait(delayMs);
      const profile = await profileApi.getProfile();
      return { profile, recipes: [], food_logs: [], water_logs: [], fridges: [] };
    },
    async requestDeletionCode(method) {
      await wait(delayMs);
      const profile = await profileApi.getProfile();
      if (!hasMethod(profile, method)) {
        throw new AuthApiError('method_not_linked', { status: 409 });
      }
    },
    async deleteAccount(method, code) {
      await wait(delayMs);
      const profile = await profileApi.getProfile();
      if (!hasMethod(profile, method)) {
        throw new AuthApiError('method_not_linked', { status: 409 });
      }
      checkCode(code);
    },
    async mergeAccounts(mergeToken) {
      await wait(delayMs);
      const pending = pendingMerges.get(mergeToken);
      if (!pending) {
        throw new AuthApiError('merge_token_invalid', { status: 400 });
      }
      pendingMerges.delete(mergeToken);
      return addContact(pending.method, pending.value);
    },
  };
}
