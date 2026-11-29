import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockAuthApi, resetAuthMock } from '../../api/authMock';
import { chefApi } from '../../api/chef';
import { resetChefMock } from '../../api/chefMock';
import { resetFridgeItemsMock } from '../../api/fridgeItemsMock';
import { resetFridgesMock } from '../../api/fridgesMock';
import { shoppingListsApi } from '../../api/shoppingLists';
import { resetShoppingListsMock } from '../../api/shoppingListsMock';
import { useAuthStore } from '../../store/authStore';
import { useUserStore } from '../../store/userStore';
import { renderAppAt } from '../auth/authTestUtils';

vi.mock('../../api/auth', async () => {
  const { createMockAuthApi } = await import('../../api/authMock');
  return { authApi: createMockAuthApi(0), isAuthMockEnabled: () => true };
});

const profile = vi.hoisted(() => ({ gender: 'female' as 'female' | 'male' | undefined }));

vi.mock('../../api/profile', () => ({
  profileApi: {
    getProfile: () =>
      Promise.resolve({
        id: 'me',
        themeColor: 'white',
        isOnboardingDone: true,
        gender: profile.gender,
      }),
    updateProfile: () => Promise.resolve({ themeColor: 'white', isOnboardingDone: true }),
  },
}));

vi.mock('../../api/fridges', async () => {
  const { createMockFridgesApi } = await import('../../api/fridgesMock');
  return { fridgesApi: createMockFridgesApi(0) };
});

vi.mock('../../api/fridgeItems', async () => {
  const { createMockFridgeItemsApi } = await import('../../api/fridgeItemsMock');
  return { fridgeItemsApi: createMockFridgeItemsApi(0) };
});

vi.mock('../../api/shoppingLists', async () => {
  const { createMockShoppingListsApi } = await import('../../api/shoppingListsMock');
  return { shoppingListsApi: createMockShoppingListsApi(0) };
});

vi.mock('../../api/chef', async () => {
  const { createMockChefApi } = await import('../../api/chefMock');
  return { chefApi: createMockChefApi(0) };
});

const FRIDGE_ID = '11111111-1111-4111-8111-111111111111';
const LIST_ID = '22222222-2222-4222-8222-222222222222';

async function openChef(entry: Parameters<typeof renderAppAt>[0] = '/chef') {
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  const router = renderAppAt(entry);
  await screen.findByText('Привітик! Що ти сьогодні хочеш поїсти?');
  return router;
}

async function askForRecipe() {
  await openChef();
  fireEvent.change(screen.getByLabelText('Повідомлення AI-кухарю'), {
    target: { value: 'Хочу сирники' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати' }));
  return screen.findByRole('article', { name: 'Сирники з йогуртом' });
}

describe('ChefPage', () => {
  beforeEach(() => {
    resetAuthMock();
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
    useUserStore.setState({ gender: null });
    profile.gender = 'female';
    resetFridgesMock([
      {
        id: FRIDGE_ID,
        name: 'Наш холодильник',
        role: 'owner',
        memberCount: 1,
        productCount: 0,
        isCurrent: true,
      },
    ]);
    resetFridgeItemsMock({ [FRIDGE_ID]: [] });
    resetShoppingListsMock({
      [FRIDGE_ID]: [
        { id: LIST_ID, name: 'Тиждень', isArchived: false, itemCount: 0, boughtCount: 0 },
      ],
    });
    resetChefMock();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('greets and offers the quick requests before the first message', async () => {
    await openChef();
    expect(screen.getByRole('heading', { level: 1, name: 'AI-кухар' })).toBeTruthy();
    const chips = screen.getByRole('group', { name: 'Швидкі запити' });
    for (const name of ['Сніданок', 'Із того, що псується', 'Щось солодке']) {
      expect(within(chips).getByRole('button', { name })).toBeTruthy();
    }
  });

  it('sends a quick request and shows the recipe card', async () => {
    const send = vi.spyOn(chefApi, 'sendMessage');
    await openChef();
    fireEvent.click(screen.getByRole('button', { name: 'Сніданок' }));
    const card = await screen.findByRole('article', { name: 'Сирники з йогуртом' });
    expect(send).toHaveBeenCalledWith(expect.any(String), 'Сніданок');
    expect(screen.getByText('Сніданок').classList.contains('fc-bubble--user')).toBe(true);
    expect(within(card).getByText('20 хв · 2 порції')).toBeTruthy();
    expect(within(card).getByText(/замінив грецьким йогуртом/)).toBeTruthy();
    expect(within(card).getByText('немає вдома')).toBeTruthy();
    expect(within(card).getByText('Обсмажте по 3 хвилини з кожного боку.')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Швидкі запити' })).toBeNull();
  });

  it('shows the typing dots while the Chef thinks', async () => {
    let answer: () => void = () => undefined;
    const real = chefApi.sendMessage.bind(chefApi);
    vi.spyOn(chefApi, 'sendMessage').mockImplementation(
      (id, text) =>
        new Promise((resolve) => {
          answer = () => void real(id, text).then(resolve);
        }),
    );
    await openChef();
    fireEvent.click(screen.getByRole('button', { name: 'Щось солодке' }));
    expect(await screen.findByText('AI-кухар пише відповідь…')).toBeTruthy();
    answer();
    await screen.findByRole('article', { name: 'Сирники з йогуртом' });
    expect(screen.queryByText('AI-кухар пише відповідь…')).toBeNull();
  });

  it('opens the spoon hint only for an ingredient that has one', async () => {
    const card = await askForRecipe();
    const hints = within(card).getAllByRole('button', { name: /^Скільки це/ });
    expect(hints).toHaveLength(1);
    expect(hints[0].getAttribute('aria-label')).toBe('Скільки це: 5 г Цукор');
    expect(hints[0].getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(hints[0]);
    expect(hints[0].getAttribute('aria-expanded')).toBe('true');
    expect(within(card).getByText('5 г цукру ≈ 1 чайна ложка')).toBeTruthy();
  });

  it('uses the gendered «cooked» button and marks the recipe', async () => {
    const answerView = vi.spyOn(chefApi, 'answerRecipeView');
    const card = await askForRecipe();
    fireEvent.click(within(card).getByRole('button', { name: 'Я приготувала' }));
    expect(await within(card).findByText(/Смачного!/)).toBeTruthy();
    expect(answerView).toHaveBeenCalledWith(expect.any(String), true);
    expect(
      (within(card).getByRole('button', { name: 'Я приготувала' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('says «Я приготував» for a male profile and the neutral form without one', async () => {
    profile.gender = 'male';
    let card = await askForRecipe();
    expect(within(card).getByRole('button', { name: 'Я приготував' })).toBeTruthy();
    cleanup();
    resetChefMock();
    profile.gender = undefined;
    card = await askForRecipe();
    expect(within(card).getByRole('button', { name: 'Страву приготовано' })).toBeTruthy();
  });

  it('adds only the missing ingredients to the chosen shopping list', async () => {
    const addItem = vi.spyOn(shoppingListsApi, 'addItem');
    const card = await askForRecipe();
    fireEvent.click(within(card).getByRole('button', { name: 'Додати відсутнє в покупки (1)' }));
    const dialog = await screen.findByRole('dialog', { name: 'Додати відсутнє в список' });
    expect(within(dialog).getByText('Борошно')).toBeTruthy();
    expect(within(dialog).queryByText('Яйця')).toBeNull();
    expect(
      ((await within(dialog).findByRole('radio', { name: 'Тиждень' })) as HTMLInputElement).checked,
    ).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Додати' }));
    expect(await within(card).findByText('Додано 1 продукт у «Тиждень».')).toBeTruthy();
    expect(addItem).toHaveBeenCalledTimes(1);
    expect(addItem).toHaveBeenCalledWith(FRIDGE_ID, LIST_ID, {
      name: 'Борошно',
      quantity: 60,
      unit: 'g',
    });
  });

  it('starts a fresh chat with the product handed over by «Приготувати з цим»', async () => {
    const send = vi.spyOn(chefApi, 'sendMessage');
    const start = vi.spyOn(chefApi, 'startConversation');
    await openChef({ pathname: '/chef', state: { prompt: 'Що приготувати з «Шпинат»?' } });
    await screen.findByRole('article', { name: 'Сирники з йогуртом' });
    expect(start).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.any(String), 'Що приготувати з «Шпинат»?');
  });

  it('keeps the message and explains when the Chef is unavailable', async () => {
    resetChefMock({ unavailable: true });
    await openChef();
    const input = screen.getByLabelText('Повідомлення AI-кухарю');
    fireEvent.change(input, { target: { value: 'Хочу борщ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати' }));
    expect((await screen.findByRole('alert')).textContent).toContain('AI-кухар зараз недоступний');
    await waitFor(() => expect((input as HTMLInputElement).value).toBe('Хочу борщ'));
    expect(screen.queryByText('Хочу борщ', { selector: 'p' })).toBeNull();
  });

  it('reopens the newest conversation of the fridge', async () => {
    await askForRecipe();
    cleanup();
    renderAppAt('/chef');
    expect(await screen.findByRole('article', { name: 'Сирники з йогуртом' })).toBeTruthy();
  });
});
