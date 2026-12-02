import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { AuthApiError } from '../../api/authErrors';
import type { Profile } from '../../api/profileTypes';
import { readRefreshToken, writeRefreshToken } from '../../api/refreshTokenStorage';
import { useAuthStore } from '../../store/authStore';
import DangerZone, { EXPORT_FILE_NAME } from './DangerZone';

const account = vi.hoisted(() => ({
  exportData: vi.fn(),
  requestDeletionCode: vi.fn(),
  deleteAccount: vi.fn(),
}));

vi.mock('../../api/account', () => ({ accountApi: account }));

const PROFILE: Profile = {
  id: 'me',
  email: 'marta@example.com',
  phone: '+380671234567',
  isTelegramLinked: false,
  themeColor: 'white',
  isOnboardingDone: true,
};

function renderDangerZone(profile: Profile = PROFILE) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <DangerZone profile={profile} />
    </QueryClientProvider>,
  );
}

// jsdom's Blob has no text(); FileReader reads it the old way.
function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });
}

function typeCode(code: string) {
  fireEvent.paste(screen.getByLabelText('Цифра 1'), { clipboardData: { getData: () => code } });
}

function openDeleteDialog() {
  fireEvent.click(screen.getByRole('button', { name: /Видалити обліковий запис/ }));
  return screen.getByRole('dialog', { name: 'Видалити обліковий запис?' });
}

beforeEach(() => {
  account.exportData.mockReset();
  account.requestDeletionCode.mockReset().mockResolvedValue(undefined);
  account.deleteAccount.mockReset().mockResolvedValue(undefined);
  useAuthStore.setState({ accessToken: 'token', status: 'authenticated' });
  writeRefreshToken('refresh');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('DangerZone', () => {
  it('saves the data as a JSON file', async () => {
    const data = { profile: { id: 'me' }, recipes: [{ id: 'r1' }] };
    account.exportData.mockResolvedValue(data);
    let savedBlob: Blob | null = null;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      savedBlob = blob;
      return 'blob:export';
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe(EXPORT_FILE_NAME);
      expect(this.href).toBe('blob:export');
    });
    renderDangerZone();

    fireEvent.click(screen.getByRole('button', { name: /Завантажити мої дані/ }));

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    const blob = savedBlob as unknown as Blob;
    expect(blob.type).toBe('application/json');
    expect(JSON.parse(await readBlob(blob))).toEqual(data);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:export');
  });

  it('says so when the data could not be downloaded', async () => {
    account.exportData.mockRejectedValue(new AuthApiError('network'));
    renderDangerZone();

    fireEvent.click(screen.getByRole('button', { name: /Завантажити мої дані/ }));

    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('explains what happens to shared fridges before anything is deleted', () => {
    renderDangerZone();
    const dialog = openDeleteDialog();

    expect(within(dialog).getByText(/Спільні холодильники перейдуть до учасника/)).toBeTruthy();
    expect(within(dialog).getByRole('radio', { name: 'Пошта' })).toBeTruthy();
    expect(within(dialog).getByRole('radio', { name: 'Телефон' })).toBeTruthy();
    expect(within(dialog).queryByRole('radio', { name: 'Telegram' })).toBeNull();
    expect(account.deleteAccount).not.toHaveBeenCalled();
  });

  it('deletes the account with the code and signs the person out', async () => {
    renderDangerZone();
    const dialog = openDeleteDialog();

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Телефон' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Надіслати код' }));
    expect(await within(dialog).findByText('Код надіслано: +380671234567')).toBeTruthy();
    expect(account.requestDeletionCode).toHaveBeenCalledWith('phone');

    typeCode('123456');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Видалити назавжди' }));

    await waitFor(() => expect(useAuthStore.getState().status).toBe('anonymous'));
    expect(account.deleteAccount).toHaveBeenCalledWith('phone', '123456');
    expect(readRefreshToken()).toBeNull();
  });

  it('keeps the account when the code is wrong', async () => {
    account.deleteAccount.mockRejectedValue(new AuthApiError('code_invalid', { status: 400 }));
    renderDangerZone();
    const dialog = openDeleteDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Надіслати код' }));
    await within(dialog).findByText('Код надіслано: marta@example.com');

    typeCode('000000');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Видалити назавжди' }));

    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'Код неправильний. Спробуйте ще раз.',
    );
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('asks for all six digits before it deletes', async () => {
    renderDangerZone();
    const dialog = openDeleteDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Надіслати код' }));
    await within(dialog).findByText('Код надіслано: marta@example.com');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Видалити назавжди' }));

    expect((await within(dialog).findByRole('alert')).textContent).toBe('Введіть усі 6 цифр коду.');
    expect(account.deleteAccount).not.toHaveBeenCalled();
  });

  it('closes the dialog with the cancel button', () => {
    renderDangerZone();
    const dialog = openDeleteDialog();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Скасувати' }));

    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
