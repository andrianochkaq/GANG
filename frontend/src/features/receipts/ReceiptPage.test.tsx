import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockAuthApi, resetAuthMock } from '../../api/authMock';
import { fridgeItemsApi } from '../../api/fridgeItems';
import { resetFridgeItemsMock } from '../../api/fridgeItemsMock';
import { resetFridgesMock } from '../../api/fridgesMock';
import { resetReceiptsMock } from '../../api/receiptsMock';
import type { ReceiptLine } from '../../api/receiptsTypes';
import { useAuthStore } from '../../store/authStore';
import { renderAppAt } from '../auth/authTestUtils';

vi.mock('../../api/auth', async () => {
  const { createMockAuthApi } = await import('../../api/authMock');
  return { authApi: createMockAuthApi(0), isAuthMockEnabled: () => true };
});

vi.mock('../../api/profile', () => ({
  profileApi: {
    getProfile: () => Promise.resolve({ id: 'me', themeColor: 'white', isOnboardingDone: true }),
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

vi.mock('../../api/products', async () => {
  const { createMockProductsApi } = await import('../../api/productsMock');
  return { productsApi: createMockProductsApi(0) };
});

vi.mock('../../api/receipts', async () => {
  const { createMockReceiptsApi } = await import('../../api/receiptsMock');
  return { receiptsApi: createMockReceiptsApi(0) };
});

const FRIDGE_ID = '11111111-1111-4111-8111-111111111111';

const LINES: ReceiptLine[] = [
  {
    name: 'Молоко 2,5%',
    quantity: 1,
    unit: 'l',
    category: 'dairy',
    confidence: 0.96,
    catalogProduct: 'milk',
  },
  {
    name: 'Сир Г.',
    quantity: 200,
    unit: 'g',
    category: 'dairy',
    confidence: 0.42,
    catalogProduct: null,
  },
  {
    name: 'Помідори',
    quantity: 500,
    unit: 'g',
    category: 'vegetables',
    confidence: 0.9,
    catalogProduct: null,
  },
];

function photo(name = 'check.jpg', type = 'image/jpeg', size = 2048): File {
  const file = new File(['receipt'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

async function openReceipt() {
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  const router = renderAppAt('/fridge/receipt');
  await screen.findByRole('heading', { level: 1, name: 'Додати з чека' });
  return router;
}

async function uploadPhoto(file = photo()) {
  const input = await screen.findByLabelText('Вибрати з галереї');
  fireEvent.change(input, { target: { files: [file] } });
}

async function openReview() {
  const router = await openReceipt();
  await uploadPhoto();
  await screen.findByRole('heading', { level: 1, name: 'Продукти з чека' });
  return router;
}

describe('ReceiptPage', () => {
  beforeEach(() => {
    resetAuthMock();
    useAuthStore.setState({ accessToken: null, status: 'unknown' });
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
    resetReceiptsMock({ lines: LINES });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('is opened from the add product screen', async () => {
    await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
    const router = renderAppAt('/fridge/add');
    fireEvent.click(await screen.findByRole('link', { name: /Додати з чека/ }));
    await waitFor(() => expect(router.getPathname()).toBe('/fridge/receipt'));
  });

  it('is opened from the «Фото чека» tile on the home screen', async () => {
    await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
    const router = renderAppAt('/');
    fireEvent.click(await screen.findByRole('link', { name: /Фото чека/ }));
    await waitFor(() => expect(router.getPathname()).toBe('/fridge/receipt'));
  });

  it('refuses a file of another type before uploading', async () => {
    const upload = vi.spyOn((await import('../../api/receipts')).receiptsApi, 'uploadReceipt');
    await openReceipt();
    await uploadPhoto(photo('scan.pdf', 'application/pdf'));
    expect(
      await screen.findByText('Підтримуємо лише фото у форматах JPEG, PNG або HEIC.'),
    ).toBeTruthy();
    expect(upload).not.toHaveBeenCalled();
  });

  it('refuses a photo over 10 MB', async () => {
    await openReceipt();
    await uploadPhoto(photo('big.jpg', 'image/jpeg', 11 * 1024 * 1024));
    expect(await screen.findByText('Фото завелике. Найбільший розмір — 10 МБ.')).toBeTruthy();
  });

  it('lists the recognized lines, all ticked, the doubtful one marked', async () => {
    await openReview();
    expect(screen.getByText('Розпізнано 3 продукти')).toBeTruthy();
    expect(
      screen.getByRole('checkbox', { name: 'Додати «Молоко 2,5%» у холодильник' }),
    ).toHaveProperty('checked', true);
    expect(screen.getByText('Перевірте назву')).toBeTruthy();
    expect(screen.getByText(/«Сир Г\.» — розпізнано неточно/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Додати 3 продукти' })).toBeTruthy();
  });

  it('adds nothing to the fridge until the person confirms', async () => {
    await openReview();
    expect(await fridgeItemsApi.listItems(FRIDGE_ID)).toEqual([]);
  });

  it('saves the edited lines and leaves out the unticked ones', async () => {
    const router = await openReview();

    fireEvent.click(screen.getByRole('button', { name: 'Змінити «Сир Г.»' }));
    fireEvent.change(screen.getByLabelText('Назва'), { target: { value: 'Сир Гауда' } });
    fireEvent.change(screen.getByLabelText('Кількість'), { target: { value: '250' } });
    expect(screen.queryByText(/розпізнано неточно/)).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Додати «Помідори» у холодильник' }));
    fireEvent.click(screen.getByRole('button', { name: 'Додати 2 продукти' }));

    await waitFor(() => expect(router.getPathname()).toBe('/fridge'));
    const items = await fridgeItemsApi.listItems(FRIDGE_ID);
    expect(items.map((item) => [item.name, item.quantity, item.unit, item.category])).toEqual([
      ['Молоко 2,5%', 1, 'l', 'dairy'],
      ['Сир Гауда', 250, 'g', 'dairy'],
    ]);
    expect(items.every((item) => item.expiresAt)).toBe(true);
  });

  it('sends the lines in one bulk call with the receipt reason', async () => {
    const addItems = vi.spyOn(fridgeItemsApi, 'addItems');
    await openReview();
    fireEvent.click(screen.getByRole('button', { name: 'Додати 3 продукти' }));
    await waitFor(() => expect(addItems).toHaveBeenCalledTimes(1));
    expect(addItems.mock.calls[0][0]).toBe(FRIDGE_ID);
    expect(addItems.mock.calls[0][1]).toHaveLength(3);
    expect(addItems.mock.calls[0][2]).toBe('receipt');
  });

  it('keeps a line with a wrong amount open and sends nothing', async () => {
    const addItems = vi.spyOn(fridgeItemsApi, 'addItems');
    await openReview();
    fireEvent.click(screen.getByRole('button', { name: 'Змінити «Помідори»' }));
    fireEvent.change(screen.getByLabelText('Кількість'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Додати 3 продукти' }));
    expect(await screen.findByText('Виправте позначені рядки.')).toBeTruthy();
    expect(addItems).not.toHaveBeenCalled();
  });

  it('shows why a receipt failed and lets the person try again', async () => {
    resetReceiptsMock({ error: 'Не вдалося прочитати чек. Сфотографуйте його ще раз.' });
    await openReceipt();
    await uploadPhoto();
    expect(
      await screen.findByText('Не вдалося прочитати чек. Сфотографуйте його ще раз.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Сфотографувати ще раз' }));
    expect(await screen.findByLabelText('Сфотографувати чек')).toBeTruthy();
  });

  it('«Перезняти» goes back to the photo step', async () => {
    await openReview();
    fireEvent.click(screen.getByRole('button', { name: 'Перезняти' }));
    expect(await screen.findByLabelText('Вибрати з галереї')).toBeTruthy();
  });
});
