import { vi } from 'vitest';

// Every logged-in screen asks the AI Chef about recipes cooked in the last
// 24 hours (CookedPromptHost). Tests talk to the in-memory Chef unless a
// test file mocks ../api/chef itself.
vi.mock('../api/chef', async () => {
  const { createMockChefApi } = await import('../api/chefMock');
  return { chefApi: createMockChefApi(0) };
});
