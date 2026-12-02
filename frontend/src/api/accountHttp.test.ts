import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DELETION_CODE_PATH,
  DELETION_PATH,
  EXPORT_PATH,
  LOGIN_METHODS_PATH,
  MERGE_PATH,
  httpAccountApi,
} from './accountHttp';
import { apiClient } from './client';
import { toProfileRequestBody } from './profileHttp';

vi.mock('./client', () => ({ apiClient: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));

const BACKEND_USER = {
  id: 'u1',
  email: 'marta@example.com',
  phone: '+380671234567',
  is_telegram_linked: true,
  theme_color: 'white',
  is_onboarding_done: true,
};

function failWith(status: number, data: unknown): AxiosError {
  return new AxiosError('failed', String(status), undefined, undefined, {
    status,
    data,
    statusText: '',
    headers: {},
    config: {} as never,
  });
}

const mockedPost = vi.mocked(apiClient.post);
const mockedGet = vi.mocked(apiClient.get);
const mockedDelete = vi.mocked(apiClient.delete);

beforeEach(() => {
  mockedPost.mockReset();
  mockedGet.mockReset();
  mockedDelete.mockReset();
});

describe('httpAccountApi', () => {
  it('links a phone and returns the profile with the new contact', async () => {
    mockedPost.mockResolvedValue({ data: BACKEND_USER });
    const result = await httpAccountApi.linkPhone('+380671234567', '123456');
    expect(mockedPost).toHaveBeenCalledWith(`${LOGIN_METHODS_PATH}/phone/`, {
      phone: '+380671234567',
      code: '123456',
    });
    expect(result).toMatchObject({
      status: 'linked',
      profile: { phone: '+380671234567', isTelegramLinked: true },
    });
  });

  it('turns 409 merge_required into an offer instead of an error', async () => {
    mockedPost.mockRejectedValue(
      failWith(409, { code: 'merge_required', merge_token: 'tok', expires_in_seconds: 600 }),
    );
    const result = await httpAccountApi.linkEmail('a@b.co', 'pass-1234', '123456');
    expect(result).toEqual({
      status: 'merge_required',
      offer: { mergeToken: 'tok', expiresInSeconds: 600 },
    });
  });

  it('keeps other 409 answers as errors with their code', async () => {
    mockedDelete.mockRejectedValue(
      failWith(409, { code: 'last_login_method', detail: 'Це єдиний спосіб входу.' }),
    );
    await expect(httpAccountApi.removeLoginMethod('email')).rejects.toMatchObject({
      code: 'last_login_method',
    });
    expect(mockedDelete).toHaveBeenCalledWith(`${LOGIN_METHODS_PATH}/email/`);
  });

  it('reads the Telegram poll: pending, linked, merge and expired', async () => {
    mockedGet.mockResolvedValueOnce({ data: { status: 'pending' } });
    await expect(httpAccountApi.getTelegramLinkStatus('t1')).resolves.toEqual({
      status: 'pending',
    });
    mockedGet.mockResolvedValueOnce({ data: { ...BACKEND_USER, status: 'confirmed' } });
    const linked = await httpAccountApi.getTelegramLinkStatus('t1');
    expect(linked.status).toBe('linked');
    mockedGet.mockRejectedValueOnce(
      failWith(409, { code: 'merge_required', merge_token: 'tok', expires_in_seconds: 60 }),
    );
    await expect(httpAccountApi.getTelegramLinkStatus('t1')).resolves.toMatchObject({
      status: 'merge_required',
    });
    mockedGet.mockRejectedValueOnce(failWith(410, { code: 'telegram_login_expired' }));
    await expect(httpAccountApi.getTelegramLinkStatus('t1')).resolves.toEqual({
      status: 'expired',
    });
  });

  it('sends the merge token, and the password only when there is one', async () => {
    mockedPost.mockResolvedValue({ data: BACKEND_USER });
    await httpAccountApi.mergeAccounts('tok');
    expect(mockedPost).toHaveBeenLastCalledWith(MERGE_PATH, { merge_token: 'tok' });
    await httpAccountApi.mergeAccounts('tok', 'pass-1234');
    expect(mockedPost).toHaveBeenLastCalledWith(MERGE_PATH, {
      merge_token: 'tok',
      password: 'pass-1234',
    });
  });

  it('starts Telegram with the poll interval in milliseconds', async () => {
    mockedPost.mockResolvedValue({
      data: { token: 't1', deep_link: 'https://t.me/bot?start=t1', poll_interval_seconds: 3 },
    });
    await expect(httpAccountApi.startTelegramLink()).resolves.toEqual({
      token: 't1',
      deepLink: 'https://t.me/bot?start=t1',
      pollIntervalMs: 3000,
    });
  });
});

describe('toProfileRequestBody for the edit screen', () => {
  it('sends name, nickname and gender; no gender means unset', () => {
    expect(toProfileRequestBody({ name: 'Марта', nickname: 'marta', gender: 'female' })).toEqual({
      name: 'Марта',
      nickname: 'marta',
      gender: 'female',
    });
    expect(toProfileRequestBody({ gender: null })).toEqual({ gender: 'unset' });
  });

  it('downloads the export as it comes', async () => {
    const data = { profile: { id: 'u1' }, recipes: [] };
    mockedGet.mockResolvedValue({ data });

    await expect(httpAccountApi.exportData()).resolves.toEqual(data);
    expect(mockedGet).toHaveBeenCalledWith(EXPORT_PATH);
  });

  it('asks for a deletion code and deletes the account with it', async () => {
    mockedPost.mockResolvedValue({ data: undefined });

    await httpAccountApi.requestDeletionCode('telegram');
    await httpAccountApi.deleteAccount('telegram', '123456');

    expect(mockedPost).toHaveBeenNthCalledWith(1, DELETION_CODE_PATH, { method: 'telegram' });
    expect(mockedPost).toHaveBeenNthCalledWith(2, DELETION_PATH, {
      method: 'telegram',
      code: '123456',
    });
  });

  it('turns a refused deletion into an error with its code', async () => {
    mockedPost.mockRejectedValue(failWith(400, { code: 'code_expired', detail: 'expired' }));

    await expect(httpAccountApi.deleteAccount('email', '123456')).rejects.toMatchObject({
      code: 'code_expired',
    });
  });
});
