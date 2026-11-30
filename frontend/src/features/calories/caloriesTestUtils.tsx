import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';

import { createMockFoodApi } from '../../api/foodMock';
import type { FoodApi, FoodGoals } from '../../api/foodTypes';

// The food API the tests talk to. A test file mocks ../../api/food with
// delegatingFoodApi, and each test starts from resetFoodApi().
export const foodTestState: { api: FoodApi } = { api: createMockFoodApi(0) };

export function resetFoodApi(goals?: FoodGoals) {
  foodTestState.api = createMockFoodApi(0, goals);
}

export const delegatingFoodApi: FoodApi = {
  getDay: (date) => foodTestState.api.getDay(date),
  getSummary: (date) => foodTestState.api.getSummary(date),
  addEntry: (entry) => foodTestState.api.addEntry(entry),
  removeEntry: (entryId) => foodTestState.api.removeEntry(entryId),
};

export function renderCalories(ui: ReactElement, path = '/calories') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}
