import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import TheWaterHeader from './TheWaterHeader';
import WaterPage from './WaterPage';
import { renderWater, resetWaterApi } from './waterTestUtils';

vi.mock('../../api/water', async () => {
  const { delegatingWaterApi } = await import('./waterTestUtils');
  return { waterApi: delegatingWaterApi };
});

function renderPageWithHeader() {
  return renderWater(
    <>
      <TheWaterHeader />
      <WaterPage />
    </>,
  );
}

describe('WaterPage', () => {
  beforeEach(() => resetWaterApi({ isEnabled: true, hasInHeader: true, goalMl: 2000 }));
  afterEach(cleanup);

  it('shows today against the goal and an empty log', async () => {
    renderPageWithHeader();

    expect(await screen.findByRole('heading', { level: 2, name: '0 л' })).toBeTruthy();
    expect(screen.getByText(/з 2 л сьогодні/)).toBeTruthy();
    expect(screen.getByText('Сьогодні ще нічого не випито.')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
  });

  it('logs a quick drink on the page and in the header button at once', async () => {
    renderPageWithHeader();
    await screen.findByRole('heading', { level: 2, name: '0 л' });

    fireEvent.click(screen.getByRole('button', { name: 'Додати 500 мл' }));

    expect(await screen.findByRole('heading', { level: 2, name: '0,5 л' })).toBeTruthy();
    expect(within(await screen.findByRole('list')).getByText('+500 мл')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Вода: 0,5 з 2 літрів/ })).toBeTruthy();
  });

  it('adds a glass from the header button and takes it back with the toast', async () => {
    renderPageWithHeader();
    await screen.findByRole('heading', { level: 2, name: '0 л' });

    fireEvent.click(screen.getByRole('button', { name: /^Вода:/ }));
    expect(await screen.findByRole('heading', { level: 2, name: '0,25 л' })).toBeTruthy();
    expect(await screen.findByText('Додано 250 мл')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }));
    expect(await screen.findByRole('heading', { level: 2, name: '0 л' })).toBeTruthy();
    expect(screen.queryByText('Додано 250 мл')).toBeNull();
  });

  it('removes a drink from the log', async () => {
    renderPageWithHeader();
    await screen.findByRole('heading', { level: 2, name: '0 л' });
    fireEvent.click(screen.getByRole('button', { name: 'Додати 150 мл' }));
    await screen.findByRole('list');

    fireEvent.click(screen.getByRole('button', { name: /^Видалити запис: 150 мл/ }));

    await waitFor(() => expect(screen.queryByRole('list')).toBeNull());
    expect(screen.getByText('Сьогодні ще нічого не випито.')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: '0 л' })).toBeTruthy();
  });

  it('hides the header button when «Показувати в шапці» is turned off', async () => {
    renderPageWithHeader();
    await screen.findByRole('heading', { level: 2, name: '0 л' });
    expect(screen.getByRole('button', { name: /^Вода:/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('switch', { name: 'Показувати в шапці' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: /^Вода:/ })).toBeNull());
    const toggle = screen.getByRole('switch', { name: 'Показувати в шапці' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });

  it('changes the goal by hand and by weight', async () => {
    renderPageWithHeader();
    await screen.findByRole('heading', { level: 2, name: '0 л' });

    fireEvent.click(screen.getByRole('button', { name: 'Більше на 50 мл' }));
    expect(await screen.findByText('2,05 л')).toBeTruthy();
    expect(screen.getByText(/з 2,05 л сьогодні/)).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: 'За вагою' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Більше на 1 кг' }));
    expect(await screen.findByText('61 кг')).toBeTruthy();
    expect(screen.getByText('≈ 1,85 л на день')).toBeTruthy();
  });

  it('offers to turn water on when it is off', async () => {
    resetWaterApi({ isEnabled: false });
    renderPageWithHeader();

    expect(await screen.findByText('Водний баланс вимкнено.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Вода:/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Увімкнути' }));

    expect(await screen.findByRole('heading', { level: 2, name: '0 л' })).toBeTruthy();
  });
});
