import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockMembersApi } from '../../api/membersMock';
import type { MembersApi } from '../../api/membersTypes';
import { APP_PATHS } from '../../routes/paths';
import MembersPage from './MembersPage';

const state = vi.hoisted(() => ({
  api: null as unknown as MembersApi,
  role: 'owner' as 'owner' | 'member',
}));

vi.mock('../../api/fridges', () => ({
  fridgesApi: {
    listFridges: async () => [
      {
        id: 'f1',
        name: 'Домашній',
        role: state.role,
        memberCount: 2,
        productCount: 5,
        isCurrent: true,
      },
    ],
  },
}));
vi.mock('../../api/members', () => ({
  membersApi: {
    listMembers: (fridgeId: string) => state.api.listMembers(fridgeId),
    approveRequest: (fridgeId: string, id: string) => state.api.approveRequest(fridgeId, id),
    rejectRequest: (fridgeId: string, id: string) => state.api.rejectRequest(fridgeId, id),
    removeMember: (fridgeId: string, id: string) => state.api.removeMember(fridgeId, id),
    listInvites: (fridgeId: string) => state.api.listInvites(fridgeId),
    createInvite: (fridgeId: string, maxUses: number) => state.api.createInvite(fridgeId, maxUses),
    revokeInvite: (fridgeId: string, id: string) => state.api.revokeInvite(fridgeId, id),
    leaveFridge: (fridgeId: string) => state.api.leaveFridge(fridgeId),
    deleteFridge: (fridgeId: string) => state.api.deleteFridge(fridgeId),
  },
}));

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[APP_PATHS.profileMembers]}>
        <Routes>
          <Route path={APP_PATHS.profileMembers} element={<MembersPage />} />
          <Route path={APP_PATHS.profile} element={<p>Профіль</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.api = createMockMembersApi(0);
  state.role = 'owner';
});

afterEach(() => {
  cleanup();
});

describe('MembersPage', () => {
  it('shows the request, the people and the owner badge', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: '1 запит на приєднання' })).toBeTruthy();
    expect(screen.getByText('Максим')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Користуються холодильником/ })).toBeTruthy();
    expect(screen.getByText('власник')).toBeTruthy();
  });

  it('approves a request and moves the person to the list', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Підтвердити запит: Максим' }));
    await waitFor(() => expect(screen.queryByText(/запит на приєднання/)).toBeNull());
    expect(screen.getByRole('heading', { name: /3 людини/ })).toBeTruthy();
  });

  it('rejects a request', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Відхилити запит: Максим' }));
    await waitFor(() => expect(screen.queryByText('Максим')).toBeNull());
    expect(screen.getByRole('heading', { name: /2 людини/ })).toBeTruthy();
  });

  it('creates a link for the chosen number of people and shows it', async () => {
    renderPage();
    const select = await screen.findByLabelText('Для скількох людей');
    fireEvent.change(select, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Створити посилання' }));
    expect(await screen.findByText(/Використано 0 з 5/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Діючі посилання' })).toBeTruthy();
  });

  it('cancels a link and removes it from the list', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Створити посилання' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Скасувати посилання' }));
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Діючі посилання' })).toBeNull(),
    );
  });

  it('removes a member after a confirmation', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Дії для Олена' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Видалити' }));
    await waitFor(() => expect(screen.queryByText('Олена')).toBeNull());
  });

  it('names the next owner before the owner leaves', async () => {
    const leaveFridge = vi.fn().mockResolvedValue(undefined);
    state.api = { ...state.api, leaveFridge };
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Вийти з холодильника' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/Новим власником стане Олена/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Вийти' }));
    await waitFor(() => expect(leaveFridge).toHaveBeenCalledWith('f1'));
    expect(await screen.findByText('Профіль')).toBeTruthy();
  });

  it('says the fridge will be deleted when the owner is alone', async () => {
    const deleteFridge = vi.fn().mockResolvedValue(undefined);
    const base = createMockMembersApi(0);
    state.api = {
      ...base,
      deleteFridge,
      listMembers: async (fridgeId) =>
        (await base.listMembers(fridgeId)).filter((member) => member.isYou),
    };
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Видалити холодильник' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/нікого немає/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Видалити' }));
    await waitFor(() => expect(deleteFridge).toHaveBeenCalledWith('f1'));
  });

  it('gives a plain member no delete and no member actions', async () => {
    state.role = 'member';
    renderPage();
    await screen.findByRole('button', { name: 'Вийти з холодильника' });
    expect(screen.queryByRole('button', { name: 'Видалити холодильник' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Дії для Олена' })).toBeNull();
  });

  it('shows no requests section when nobody waits', async () => {
    const base = createMockMembersApi(0);
    state.api = {
      ...base,
      listMembers: async (fridgeId) =>
        (await base.listMembers(fridgeId)).filter((member) => member.status === 'active'),
    };
    renderPage();
    await screen.findByRole('heading', { name: /Користуються холодильником/ });
    expect(screen.queryByText(/запит на приєднання/)).toBeNull();
  });

  it('offers a retry when the list fails', async () => {
    state.api = { ...state.api, listMembers: vi.fn().mockRejectedValue(new Error('x')) };
    renderPage();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Спробувати ще раз' })).toBeTruthy();
  });
});
