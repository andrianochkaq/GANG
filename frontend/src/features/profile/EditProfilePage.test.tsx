import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { MOCK_TAKEN_PHONE, createMockAccountApi } from '../../api/accountMock';
import type { AccountApi } from '../../api/accountTypes';
import { MOCK_CODE } from '../../api/authMock';
import { createMockProfileApi, resetProfileMock } from '../../api/profileMock';
import type { ProfileApi, ProfilePatch } from '../../api/profileTypes';
import { useUserStore } from '../../store/userStore';
import EditProfilePage from './EditProfilePage';

const apis = vi.hoisted(() => ({
  profile: null as unknown as ProfileApi,
  account: null as unknown as AccountApi,
}));

vi.mock('../../api/profile', () => ({
  profileApi: {
    getProfile: () => apis.profile.getProfile(),
    updateProfile: (patch: ProfilePatch) => apis.profile.updateProfile(patch),
  },
}));
vi.mock('../../api/account', () => ({
  accountApi: new Proxy(
    {},
    {
      get:
        (_target, key: string) =>
        (...args: unknown[]) =>
          (apis.account as unknown as Record<string, (...rest: unknown[]) => unknown>)[key](
            ...args,
          ),
    },
  ),
}));
vi.mock('../../api/auth', () => ({
  isAuthMockEnabled: () => true,
  authApi: { requestPasswordReset: vi.fn().mockResolvedValue(undefined) },
}));

function renderEdit() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <EditProfilePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function typeCode(code: string) {
  fireEvent.paste(screen.getByLabelText('Цифра 1'), { clipboardData: { getData: () => code } });
}

async function addPhone(number: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'Додати: Телефон' }));
  fireEvent.change(screen.getByLabelText('Номер телефону'), { target: { value: number } });
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати код' }));
  await screen.findByLabelText('Цифра 1');
  typeCode(MOCK_CODE);
  fireEvent.click(screen.getByRole('button', { name: 'Підтвердити' }));
}

beforeEach(async () => {
  resetProfileMock();
  apis.profile = createMockProfileApi(0);
  apis.account = createMockAccountApi(0);
  await apis.profile.updateProfile({ email: 'marta@example.com' });
  useUserStore.setState({ gender: null });
});

afterEach(cleanup);

describe('EditProfilePage', () => {
  it('changes the gendered words at once and saves the gender', async () => {
    renderEdit();
    const group = await screen.findByRole('radiogroup', { name: 'Стать' });
    fireEvent.click(within(group).getByRole('radio', { name: 'Жіночий' }));
    expect(useUserStore.getState().gender).toBe('female');
    await waitFor(async () => expect((await apis.profile.getProfile()).gender).toBe('female'));
    fireEvent.click(within(group).getByRole('radio', { name: 'Не вказано' }));
    expect(useUserStore.getState().gender).toBeNull();
  });

  it('puts the gender back when saving fails', async () => {
    renderEdit();
    const group = await screen.findByRole('radiogroup', { name: 'Стать' });
    apis.profile = {
      getProfile: apis.profile.getProfile,
      updateProfile: () => Promise.reject(new Error('offline')),
    };
    fireEvent.click(within(group).getByRole('radio', { name: 'Чоловічий' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(useUserStore.getState().gender).toBeNull();
  });

  it('saves the name and the nickname with the one primary button', async () => {
    renderEdit();
    fireEvent.change(await screen.findByLabelText('Ім’я'), { target: { value: ' Марта ' } });
    fireEvent.change(screen.getByLabelText('Псевдонім для запрошень'), {
      target: { value: 'marta' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }));
    expect(await screen.findByText('Зміни збережено.')).toBeTruthy();
    expect(await apis.profile.getProfile()).toMatchObject({ name: 'Марта', nickname: 'marta' });
  });

  it('adds a phone with the SMS code', async () => {
    renderEdit();
    await addPhone('67 123 45 67');
    await waitFor(() => expect(screen.getByText('+380671234567')).toBeTruthy());
    expect(screen.queryByLabelText('Цифра 1')).toBeNull();
  });

  it('offers a merge for a phone from another account and merges on confirm', async () => {
    renderEdit();
    await addPhone(MOCK_TAKEN_PHONE.replace('+380', ''));
    expect(await screen.findByText('Цей контакт уже є в іншому акаунті')).toBeTruthy();
    expect(screen.getByText('Інший акаунт після цього буде видалено.', { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Об’єднати акаунти' }));
    await waitFor(() => expect(screen.getByText(MOCK_TAKEN_PHONE)).toBeTruthy());
    expect(screen.queryByText('Цей контакт уже є в іншому акаунті')).toBeNull();
  });

  it('keeps the profile unchanged when the merge is declined', async () => {
    renderEdit();
    await addPhone(MOCK_TAKEN_PHONE.replace('+380', ''));
    fireEvent.click(await screen.findByRole('button', { name: 'Не об’єднувати' }));
    expect(screen.queryByText(MOCK_TAKEN_PHONE)).toBeNull();
    expect((await apis.profile.getProfile()).phone).toBeUndefined();
  });

  it('explains why the last way to sign in cannot be removed', async () => {
    renderEdit();
    fireEvent.click(await screen.findByRole('button', { name: 'Видалити: Електронна пошта' }));
    expect(await screen.findByText('Це єдиний спосіб входу. Спочатку додайте інший.')).toBeTruthy();
    expect(screen.getByText('marta@example.com')).toBeTruthy();
  });

  it('removes a method when another one remains', async () => {
    await apis.profile.updateProfile({ phone: '+380671234567' });
    renderEdit();
    fireEvent.click(await screen.findByRole('button', { name: 'Видалити: Телефон' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Додати: Телефон' })).toBeTruthy(),
    );
  });

  it('shows the change-password row only with an email and sends the letter', async () => {
    renderEdit();
    fireEvent.click(await screen.findByRole('button', { name: 'Надіслати лист' }));
    expect(await screen.findByText(/Ми надіслали лист на marta@example.com/)).toBeTruthy();
  });
});
