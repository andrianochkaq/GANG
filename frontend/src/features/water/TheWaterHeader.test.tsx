import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../../i18n';
import TheWaterHeader from './TheWaterHeader';
import { renderWater, resetWaterApi } from './waterTestUtils';

vi.mock('../../api/water', async () => {
  const { delegatingWaterApi } = await import('./waterTestUtils');
  return { waterApi: delegatingWaterApi };
});

const PILL_NAME = /^Вода:/;
const BANNER_TEXT = /Нагадування зникне/;

describe('TheWaterHeader', () => {
  afterEach(cleanup);

  describe('with water on', () => {
    beforeEach(() => resetWaterApi({ isEnabled: true, hasInHeader: true, goalMl: 1000 }));

    it.each(['/', '/chef', '/profile'])('shows the pill on %s', async (path) => {
      renderWater(<TheWaterHeader />, path);

      const pill = await screen.findByRole('button', { name: PILL_NAME });
      expect(pill.textContent).toContain('0 / 1 л');
      expect(pill.getAttribute('aria-label')).toBe('Вода: 0 з 1 літрів. Додати 250 мл');
    });

    it('shows the «behind» banner and drops it once the goal is reached', async () => {
      renderWater(<TheWaterHeader />, '/');
      expect(await screen.findByText(BANNER_TEXT)).toBeTruthy();
      const link = screen.getByRole('link', { name: 'Додати воду' });
      expect(link.getAttribute('href')).toBe('/water');

      const totals = ['0,25', '0,5', '0,75', '1'];
      for (const total of totals) {
        fireEvent.click(screen.getByRole('button', { name: PILL_NAME }));
        const label = `Вода: ${total} з 1`;
        await waitFor(() => {
          const pill = screen.getByRole('button', { name: PILL_NAME });
          expect(pill.getAttribute('aria-label')).toContain(label);
        });
      }

      await waitFor(() => expect(screen.queryByText(BANNER_TEXT)).toBeNull());
    });

    it('does not show the banner on the Water page itself', async () => {
      renderWater(<TheWaterHeader />, '/water');

      await screen.findByRole('button', { name: PILL_NAME });
      expect(screen.queryByText(BANNER_TEXT)).toBeNull();
    });
  });

  it('hides the pill but keeps the banner when it is off in the header', async () => {
    resetWaterApi({ isEnabled: true, hasInHeader: false, goalMl: 1000 });
    renderWater(<TheWaterHeader />, '/');

    expect(await screen.findByText(BANNER_TEXT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: PILL_NAME })).toBeNull();
  });

  it('shows nothing while water is off', async () => {
    resetWaterApi({ isEnabled: false, hasInHeader: true });
    const { container } = renderWater(<TheWaterHeader />, '/');

    await waitFor(() => expect(container.textContent).toBe(''));
    expect(screen.queryByRole('button', { name: PILL_NAME })).toBeNull();
    expect(screen.queryByText(BANNER_TEXT)).toBeNull();
  });
});
