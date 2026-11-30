import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';

import { createMockCaloriesApi } from '../../api/caloriesMock';
import type { MockFoodProduct } from '../../api/caloriesMock';
import type { CaloriesApi, CaloriesSettings } from '../../api/caloriesTypes';

// The food API the tests talk to. A test file mocks ../../api/calories with
// delegatingCaloriesApi, and each test starts from resetCaloriesApi().
export const caloriesTestState: { api: CaloriesApi } = { api: createMockCaloriesApi(0) };

export function resetCaloriesApi(
  settings: Partial<CaloriesSettings> = {},
  products: Record<string, MockFoodProduct> = {},
) {
  caloriesTestState.api = createMockCaloriesApi(0, settings, products);
}

export const delegatingCaloriesApi: CaloriesApi = {
  getSettings: () => caloriesTestState.api.getSettings(),
  updateSettings: (patch) => caloriesTestState.api.updateSettings(patch),
  getDay: (date) => caloriesTestState.api.getDay(date),
  addEntry: (entry) => caloriesTestState.api.addEntry(entry),
  removeEntry: (entryId) => caloriesTestState.api.removeEntry(entryId),
};

export function renderCalories(ui: ReactElement, path = '/calories') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}
