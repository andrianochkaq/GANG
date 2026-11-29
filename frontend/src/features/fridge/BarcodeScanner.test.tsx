import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import { createMockAuthApi, resetAuthMock } from '../../api/authMock';
import { fridgeItemsApi } from '../../api/fridgeItems';
import { resetFridgeItemsMock } from '../../api/fridgeItemsMock';
import { resetFridgesMock } from '../../api/fridgesMock';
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

const FRIDGE_ID = '11111111-1111-4111-8111-111111111111';
// productsMock: milk from the catalog, honey from Open Food Facts.
const MILK_CODE = '4820000000017';
const HONEY_CODE = '4006381333931';
const UNKNOWN_CODE = '4820000000024';

type MediaDevicesStub = { getUserMedia: (constraints: unknown) => Promise<unknown> };

function setMediaDevices(value: MediaDevicesStub | undefined) {
  Object.defineProperty(navigator, 'mediaDevices', { value, configurable: true });
}

function fakeStream() {
  const track = { stop: vi.fn() };
  return { stream: { getTracks: () => [track] }, track };
}

async function openScanner() {
  await createMockAuthApi(0).loginEmail('marta@example.com', 'freecook26');
  const router = renderAppAt('/fridge/add');
  await screen.findByText('У «Наш холодильник»');
  fireEvent.click(screen.getByRole('button', { name: 'Сканувати штрихкод' }));
  await screen.findByRole('dialog', { name: 'Сканувати штрихкод' });
  return router;
}

function typeCode(code: string) {
  fireEvent.change(screen.getByLabelText('Цифри під штрихкодом'), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Знайти' }));
}

describe('BarcodeScanner', () => {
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
    setMediaDevices(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    setMediaDevices(undefined);
    delete (window as { BarcodeDetector?: unknown }).BarcodeDetector;
  });

  it('explains a refused camera and offers to type the code', async () => {
    setMediaDevices({
      getUserMedia: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
    });
    await openScanner();
    expect(await screen.findByText(/Немає доступу до камери/)).toBeTruthy();
    expect(screen.getByLabelText('Цифри під штрихкодом')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ввести продукт вручну' })).toBeTruthy();
  });

  it('says so when the device has no camera', async () => {
    await openScanner();
    expect(await screen.findByText(/Камера недоступна на цьому пристрої/)).toBeTruthy();
  });

  it('a known code fills name, category and unit', async () => {
    await openScanner();
    typeCode(MILK_CODE);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((screen.getByLabelText('Назва') as HTMLInputElement).value).toBe('Молоко');
    expect(screen.getByRole('button', { name: 'Молочне' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect((screen.getByLabelText('Одиниця') as HTMLSelectElement).value).toBe('l');
    expect(
      screen.getByText(`Заповнено за штрихкодом ${MILK_CODE}. Вкажіть кількість і термін.`),
    ).toBeTruthy();
  });

  it('credits Open Food Facts for what came from it', async () => {
    await openScanner();
    typeCode(HONEY_CODE);
    const credit = await screen.findByRole('link', { name: 'Дані: Open Food Facts (ODbL)' });
    expect(credit.getAttribute('href')).toBe(
      `https://world.openfoodfacts.org/product/${HONEY_CODE}`,
    );
  });

  it('an unknown code goes back to manual entry with the code kept', async () => {
    await openScanner();
    typeCode(UNKNOWN_CODE);
    expect(
      await screen.findByText(
        `Продукт зі штрихкодом ${UNKNOWN_CODE} не знайдено. Введіть назву вручну.`,
      ),
    ).toBeTruthy();
    expect((screen.getByLabelText('Назва') as HTMLInputElement).value).toBe('');
  });

  it('refuses a typed code with a wrong check digit', async () => {
    const lookup = vi.spyOn((await import('../../api/products')).productsApi, 'lookupBarcode');
    await openScanner();
    typeCode('4820000000018');
    expect(await screen.findByText('Перевірте код: потрібно 8, 12 або 13 цифр.')).toBeTruthy();
    expect(lookup).not.toHaveBeenCalled();
  });

  it('reads a code from the camera and turns the camera off after', async () => {
    const { stream, track } = fakeStream();
    setMediaDevices({ getUserMedia: () => Promise.resolve(stream) });
    Object.defineProperty(HTMLMediaElement.prototype, 'readyState', {
      get: () => 4,
      configurable: true,
    });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    class FakeDetector {
      static getSupportedFormats = () => Promise.resolve(['ean_13', 'qr_code']);
      detect = () => Promise.resolve([{ rawValue: MILK_CODE, format: 'ean_13' }]);
    }
    (window as { BarcodeDetector?: unknown }).BarcodeDetector = FakeDetector;

    await openScanner();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 3000 });
    expect((screen.getByLabelText('Назва') as HTMLInputElement).value).toBe('Молоко');
    expect(track.stop).toHaveBeenCalled();
    expect(await fridgeItemsApi.listItems(FRIDGE_ID)).toEqual([]);
  });

  it('closing the scanner leaves the form as it was', async () => {
    await openScanner();
    fireEvent.click(screen.getByRole('button', { name: 'Закрити сканер' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((screen.getByLabelText('Назва') as HTMLInputElement).value).toBe('');
  });
});
