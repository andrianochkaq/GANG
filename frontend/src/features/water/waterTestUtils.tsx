import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';

import { createMockWaterApi } from '../../api/waterMock';
import type { WaterApi, WaterSettings } from '../../api/waterTypes';

// The water API the tests talk to. A test file mocks ../../api/water with
// delegatingWaterApi, and each test starts from resetWaterApi().
export const waterTestState: { api: WaterApi } = { api: createMockWaterApi(0) };

export function resetWaterApi(settings: Partial<WaterSettings> = {}) {
  waterTestState.api = createMockWaterApi(0, settings);
}

export const delegatingWaterApi: WaterApi = {
  getStatus: () => waterTestState.api.getStatus(),
  addEntry: (amountMl) => waterTestState.api.addEntry(amountMl),
  removeEntry: (entryId) => waterTestState.api.removeEntry(entryId),
  getSettings: () => waterTestState.api.getSettings(),
  updateSettings: (patch) => waterTestState.api.updateSettings(patch),
};

export function renderWater(ui: ReactElement, path = '/water') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}
