import { isAxiosError } from 'axios';
import { z } from 'zod';

import type { AccountApi, LinkResult, MergeOffer, TelegramLinkStatus } from './accountTypes';
import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import { toProfile } from './profileHttp';

export const LOGIN_METHODS_PATH = '/api/me/login-methods';
export const MERGE_PATH = '/api/me/merge/';
export const EXPORT_PATH = '/api/me/export/';
export const DELETION_CODE_PATH = '/api/me/deletion/code/';
export const DELETION_PATH = '/api/me/deletion/';

const HTTP_CONFLICT = 409;
const HTTP_GONE = 410;
const MILLISECONDS_PER_SECOND = 1000;
const DEFAULT_POLL_INTERVAL_SECONDS = 2;

const mergeRequiredSchema = z.object({
  code: z.literal('merge_required'),
  merge_token: z.string(),
  expires_in_seconds: z.number(),
});

const telegramStartSchema = z.object({
  token: z.string(),
  deep_link: z.string(),
  poll_interval_seconds: z.number().optional(),
});

const telegramStatusSchema = z.object({ status: z.enum(['pending', 'confirmed']) });

// 409 merge_required is an answer, not a failure: the contact is taken and
// the person is asked whether to merge. Any other error is thrown.
export function readMergeOffer(error: unknown): MergeOffer | null {
  if (!isAxiosError(error) || error.response?.status !== HTTP_CONFLICT) {
    return null;
  }
  const body = mergeRequiredSchema.safeParse(error.response.data);
  if (!body.success) {
    return null;
  }
  return { mergeToken: body.data.merge_token, expiresInSeconds: body.data.expires_in_seconds };
}

async function postLink(path: string, body: Record<string, unknown>): Promise<LinkResult> {
  try {
    const response = await apiClient.post(path, body);
    return { status: 'linked', profile: toProfile(response.data) };
  } catch (error) {
    const offer = readMergeOffer(error);
    if (offer) {
      return { status: 'merge_required', offer };
    }
    throw toAuthApiError(error);
  }
}

async function postWithoutResult(path: string, body: Record<string, unknown>): Promise<void> {
  try {
    await apiClient.post(path, body);
  } catch (error) {
    throw toAuthApiError(error);
  }
}

export const httpAccountApi: AccountApi = {
  requestEmailLinkCode(email, password) {
    return postWithoutResult(`${LOGIN_METHODS_PATH}/email/code/`, { email, password });
  },
  linkEmail(email, password, code) {
    return postLink(`${LOGIN_METHODS_PATH}/email/`, { email, password, code });
  },
  requestPhoneLinkCode(phone) {
    return postWithoutResult(`${LOGIN_METHODS_PATH}/phone/code/`, { phone });
  },
  linkPhone(phone, code) {
    return postLink(`${LOGIN_METHODS_PATH}/phone/`, { phone, code });
  },
  async startTelegramLink() {
    try {
      const response = await apiClient.post(`${LOGIN_METHODS_PATH}/telegram/start/`);
      const data = telegramStartSchema.parse(response.data);
      return {
        token: data.token,
        deepLink: data.deep_link,
        pollIntervalMs:
          (data.poll_interval_seconds ?? DEFAULT_POLL_INTERVAL_SECONDS) * MILLISECONDS_PER_SECOND,
      };
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async getTelegramLinkStatus(token): Promise<TelegramLinkStatus> {
    try {
      const response = await apiClient.get(
        `${LOGIN_METHODS_PATH}/telegram/status/${encodeURIComponent(token)}/`,
      );
      const { status } = telegramStatusSchema.parse(response.data);
      if (status === 'pending') {
        return { status: 'pending' };
      }
      return { status: 'linked', profile: toProfile(response.data) };
    } catch (error) {
      const offer = readMergeOffer(error);
      if (offer) {
        return { status: 'merge_required', offer };
      }
      if (isAxiosError(error) && error.response?.status === HTTP_GONE) {
        return { status: 'expired' };
      }
      throw toAuthApiError(error);
    }
  },
  async removeLoginMethod(method) {
    try {
      const response = await apiClient.delete(`${LOGIN_METHODS_PATH}/${method}/`);
      return toProfile(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async mergeAccounts(mergeToken, password) {
    try {
      const body: Record<string, unknown> = { merge_token: mergeToken };
      if (password) {
        body.password = password;
      }
      const response = await apiClient.post(MERGE_PATH, body);
      return toProfile(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async exportData() {
    try {
      const response = await apiClient.get(EXPORT_PATH);
      return response.data;
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  requestDeletionCode(method) {
    return postWithoutResult(DELETION_CODE_PATH, { method });
  },
  deleteAccount(method, code) {
    return postWithoutResult(DELETION_PATH, { method, code });
  },
};
