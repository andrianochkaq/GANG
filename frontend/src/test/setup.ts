import { vi } from 'vitest';

// Every logged-in screen asks the AI Chef about recipes cooked in the last
// 24 hours (CookedPromptHost). Tests talk to the in-memory Chef unless a
// test file mocks ../api/chef itself.
vi.mock('../api/chef', async () => {
  const { createMockChefApi } = await import('../api/chefMock');
  return { chefApi: createMockChefApi(0) };
});

// Every logged-in screen also shows the header water button (TheWaterHeader).
// Tests talk to an in-memory water API with water off, unless a test file
// mocks ../api/water itself.
vi.mock('../api/water', async () => {
  const { createMockWaterApi } = await import('../api/waterMock');
  return { waterApi: createMockWaterApi(0, { isEnabled: false }) };
});

// The nav reads the calorie settings, so every logged-in screen asks for
// them. Tests talk to an in-memory food API with the tracker on, unless a
// test file mocks ../api/calories itself.
vi.mock('../api/calories', async () => {
  const { createMockCaloriesApi } = await import('../api/caloriesMock');
  return { caloriesApi: createMockCaloriesApi(0) };
});
