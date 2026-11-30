import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockAuthApi, resetAuthMock } from '../../api/authMock';
import type { Fridge } from '../../api/fridgesTypes';
import type { Profile } from '../../api/profileTypes';
import { resetCaloriesApi } from '../../features/calories/caloriesTestUtils';
import { useUpdateCaloriesSettings } from '../../features/calories/useCalories';
import { renderAppAt } from '../../features/auth/authTestUtils';
import { useAuthStore } from '../../store/authStore';
import AppShell from './AppShell';
import Sidebar from './Sidebar';
import { getNavItems } from './navItems';

const profileState: { value: Profile } = {
  value: { themeColor: 'white', isOnboardingDone: true },
};

vi.mock('../../api/auth', async () => {
  const { createMockAuthApi } = await import('../../api/authMock');
  return { authApi: createMockAuthApi(0), isAuthMockEnabled: () => true };
});

// null: the list never arrives (still loading).
const fridgesState: { value: Fridge[] | null } = { value: [] };

vi.mock('../../api/fridges', () => ({
  fridgesApi: {
    listFridges: () =>
      fridgesState.value ? Promise.resolve(fridgesState.value) : new Promise(() => undefined),
  },
}));

vi.mock('../../api/calories', async () => {
  const { delegatingCaloriesApi } = await import('../../features/calories/caloriesTestUtils');
  return { caloriesApi: delegatingCaloriesApi };
});

vi.mock('../../api/profile', () => ({
  profileApi: {
    getProfile: () => Promise.resolve(profileState.value),
    updateProfile: () => Promise.resolve(profileState.value),
  },
}));

// Both navs are in the DOM; CSS shows one per width (jsdom applies no media
// queries). The bottom nav is the second «Основна навігація».
function getNavs() {
  return screen.getAllByRole('navigation', { name: 'Основна навігація' });
}

async function renderLoggedInAt(path: string) {
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  const router = renderAppAt(path);
  await screen.findByRole('heading', { level: 1 });
  return router;
}

describe('AppShell', () => {
  beforeEach(() => {
    resetAuthMock();
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
    profileState.value = { themeColor: 'white', isOnboardingDone: true };
    fridgesState.value = [];
    resetCaloriesApi({ isEnabled: true });
  });

  afterEach(cleanup);

  it('shows the four tabs in the design order in both navs', async () => {
    await renderLoggedInAt('/');
    for (const nav of getNavs()) {
      expect(within(nav).getByRole('link', { name: 'Холодильник' })).toBeTruthy();
      expect(within(nav).getByRole('link', { name: 'AI-кухар' })).toBeTruthy();
      expect(within(nav).getByRole('link', { name: 'Калорії' })).toBeTruthy();
      expect(within(nav).getByRole('link', { name: 'Профіль' })).toBeTruthy();
    }
    const bottomLabels = within(getNavs()[1])
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(bottomLabels).toEqual(['Холодильник', 'AI-кухар', 'Калорії', 'Профіль']);
  });

  it.each([
    ['AI-кухар', '/chef'],
    ['Калорії', '/calories'],
    ['Профіль', '/profile'],
    ['Холодильник', '/'],
  ])('opens %s at %s from the bottom nav', async (label, path) => {
    const router = await renderLoggedInAt(path === '/' ? '/profile' : '/');
    fireEvent.click(within(getNavs()[1]).getByRole('link', { name: label }));

    // Home greets the user; the other tabs are titled by their name.
    const title = path === '/' ? /^Добр/ : label;
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeTruthy();
    expect(router.getPathname()).toBe(path);
    const active = within(getNavs()[1]).getByRole('link', { name: label });
    expect(active.getAttribute('aria-current')).toBe('page');
  });

  it('opens Shopping and the fridge list from the sidebar', async () => {
    const router = await renderLoggedInAt('/');
    const sidebar = getNavs()[0];

    fireEvent.click(within(sidebar).getByRole('link', { name: /Покупки/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Покупки' })).toBeTruthy();
    expect(router.getPathname()).toBe('/shopping');

    fireEvent.click(within(getNavs()[0]).getByRole('link', { name: /Ваш холодильник/ }));
    expect(await screen.findByRole('dialog', { name: 'Ваші холодильники' })).toBeTruthy();
    expect(router.getPathname()).toBe('/fridges');
  });

  it('keeps the bottom nav on Shopping but not on other sub-screens', async () => {
    await renderLoggedInAt('/shopping');
    expect(getNavs()).toHaveLength(2);
    cleanup();

    await renderLoggedInAt('/recipes');
    expect(getNavs()).toHaveLength(1);
  });

  it('shows «not found» with the nav for an unknown path', async () => {
    await renderLoggedInAt('/no-such-page');

    expect(screen.getByRole('heading', { level: 1, name: 'Сторінку не знайдено' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'На головну' }).getAttribute('href')).toBe('/');
    expect(getNavs()).toHaveLength(2);
  });

  it('hides Calories when the calorie settings turn it off and leaves its route', async () => {
    resetCaloriesApi({ isEnabled: false });
    const router = await renderLoggedInAt('/calories');

    await waitFor(() => expect(router.getPathname()).toBe('/'));
    for (const nav of getNavs()) {
      expect(within(nav).queryByRole('link', { name: 'Калорії' })).toBeNull();
    }
  });

  it('keeps Calories off the nav of an account with the tracker off', async () => {
    resetCaloriesApi({ isEnabled: false });
    await renderLoggedInAt('/');

    await waitFor(() => {
      for (const nav of getNavs()) {
        expect(within(nav).queryByRole('link', { name: 'Калорії' })).toBeNull();
      }
    });
  });
});

function CaloriesSwitch() {
  const update = useUpdateCaloriesSettings();
  return (
    <button type="button" onClick={() => update.mutate({ isEnabled: false })}>
      Вимкнути калорії
    </button>
  );
}

describe('AppShell calorie switch', () => {
  beforeEach(() => {
    fridgesState.value = [];
    resetCaloriesApi({ isEnabled: true });
  });

  afterEach(cleanup);

  it('removes the Calories tab at once when the tracker is turned off', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<CaloriesSwitch />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findAllByRole('link', { name: 'Калорії' })).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Вимкнути калорії' }));

    await waitFor(() => expect(screen.queryAllByRole('link', { name: 'Калорії' })).toHaveLength(0));
  });
});

describe('Sidebar', () => {
  afterEach(cleanup);

  function renderSidebar(props: Partial<Parameters<typeof Sidebar>[0]> = {}) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="*" element={<Sidebar items={getNavItems(true)} {...props} />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it('shows the current fridge from the API and the open shopping count', async () => {
    fridgesState.value = [
      { id: 'a', name: 'Home', role: 'owner', memberCount: 1, productCount: 0, isCurrent: false },
      {
        id: 'b',
        name: 'Наш холодильник',
        role: 'member',
        memberCount: 3,
        productCount: 12,
        isCurrent: true,
      },
    ];
    renderSidebar({ openShoppingCount: 5 });

    expect(await screen.findByText('Наш холодильник')).toBeTruthy();
    expect(screen.getByText('3 учасники · змінити')).toBeTruthy();
    expect(screen.getByText('5 покупок')).toBeTruthy();
  });

  it('shows a neutral card and no count before the data exists', () => {
    fridgesState.value = null;
    renderSidebar();

    expect(screen.getByText('Ваш холодильник')).toBeTruthy();
    expect(screen.getByText('змінити')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Покупки' })).toBeTruthy();
  });
});
