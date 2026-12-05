import { expect } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';

import { readEmailCode } from './mailpit';
import { API_URL, REFRESH_TOKEN_STORAGE_KEY, TEST_PASSWORD } from './stack';

export type TestUser = { email: string; access: string; refresh: string };

export type SeedItem = {
  name: string;
  quantity: string;
  unit: 'g' | 'kg' | 'ml' | 'l' | 'pcs' | 'pack';
};

export function buildTestEmail(): string {
  const unique = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  return `e2e-${unique}@example.com`;
}

function authHeaders(access: string): Record<string, string> {
  return { Authorization: `Bearer ${access}` };
}

// Signs a user up through the API: register, read the code from Mailpit, verify.
export async function createVerifiedUser(request: APIRequestContext): Promise<TestUser> {
  const email = buildTestEmail();
  const register = await request.post(`${API_URL}/api/auth/email-register/`, {
    data: { email, password: TEST_PASSWORD },
  });
  expect(register.ok()).toBeTruthy();
  const code = await readEmailCode(request, email);
  const verify = await request.post(`${API_URL}/api/auth/email-verify/`, {
    data: { email, code },
  });
  expect(verify.ok()).toBeTruthy();
  const tokens = (await verify.json()) as { access: string; refresh: string };
  return { email, access: tokens.access, refresh: tokens.refresh };
}

// Returns the id of the user's fridge; creates one when the account has none.
export async function ensureFridge(request: APIRequestContext, user: TestUser): Promise<string> {
  const list = await request.get(`${API_URL}/api/fridges/`, { headers: authHeaders(user.access) });
  expect(list.ok()).toBeTruthy();
  const body = (await list.json()) as { id: string }[] | { results: { id: string }[] };
  const fridges = Array.isArray(body) ? body : body.results;
  if (fridges.length > 0) return fridges[0].id;
  const created = await request.post(`${API_URL}/api/fridges/`, {
    headers: authHeaders(user.access),
    data: { name: 'Холодильник e2e' },
  });
  expect(created.ok()).toBeTruthy();
  return ((await created.json()) as { id: string }).id;
}

export async function addFridgeItems(
  request: APIRequestContext,
  user: TestUser,
  fridgeId: string,
  items: SeedItem[],
): Promise<void> {
  for (const item of items) {
    const response = await request.post(`${API_URL}/api/fridges/${fridgeId}/items/`, {
      headers: authHeaders(user.access),
      data: { ...item, category: 'other' },
    });
    expect(response.ok()).toBeTruthy();
  }
}

export async function listFridgeItems(
  request: APIRequestContext,
  user: TestUser,
  fridgeId: string,
): Promise<{ name: string; quantity: string; unit: string }[]> {
  const response = await request.get(`${API_URL}/api/fridges/${fridgeId}/items/`, {
    headers: authHeaders(user.access),
  });
  expect(response.ok()).toBeTruthy();
  const page = (await response.json()) as { results: { name: string; quantity: string; unit: string }[] };
  return page.results;
}

// Starts the browser already signed in: the SPA refreshes its session from
// the stored token, like on a page reload. The token is written only when
// none is stored, so a rotated token is never overwritten.
export async function signInBrowser(page: Page, user: TestUser): Promise<void> {
  await page.addInitScript(
    ({ key, token }) => {
      if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, token);
    },
    { key: REFRESH_TOKEN_STORAGE_KEY, token: user.refresh },
  );
}

// A new account lands on the colour screen once; confirm it to reach the app.
// The colour step always happens on the home screen, then the wanted path is
// opened: some screens (adding a product, the recipe editor) have no bottom
// navigation to wait for.
export async function openApp(page: Page, path = '/'): Promise<void> {
  await page.goto('/');
  const done = page.getByRole('button', { name: 'Готово' });
  const nav = page.getByRole('navigation', { name: 'Основна навігація' });
  await expect(done.or(nav)).toBeVisible();
  if (await done.isVisible()) {
    await done.click();
    await expect(nav).toBeVisible();
  }
  if (path !== '/') await page.goto(path);
}

// Django's debug page of a crash is a long HTML page. The useful parts are the
// error and where it was raised; other bodies (JSON errors) are cut short.
function describeBackendError(body: string): string {
  const pick = (pattern: RegExp): string | undefined => pattern.exec(body)?.[1]?.trim();
  const title = pick(/<title>([\s\S]*?)<\/title>/);
  const value = pick(/<pre class="exception_value">([\s\S]*?)<\/pre>/);
  const location = pick(/<th>Exception Location:<\/th>\s*<td>([\s\S]*?)<\/td>/);
  if (!title && !value && !location) return body.slice(0, 800);
  return [title, value, location].filter(Boolean).join(' | ').replace(/\s+/g, ' ').slice(0, 800);
}

// For a failed chef journey: asks the AI Chef through the API and returns what
// the backend answered (status and the start of the body), so the report of a
// failed run names the cause instead of the generic message of the page.
export async function probeChefApi(
  request: APIRequestContext,
  user: TestUser,
  fridgeId: string,
): Promise<string> {
  try {
    const headers = authHeaders(user.access);
    const conversation = await request.post(`${API_URL}/api/chef/conversations/`, {
      headers,
      data: { fridge: fridgeId },
    });
    if (!conversation.ok()) {
      return `start ${conversation.status()}: ${describeBackendError(await conversation.text())}`;
    }
    const { id } = (await conversation.json()) as { id: string };
    const message = await request.post(`${API_URL}/api/chef/conversations/${id}/messages/`, {
      headers,
      data: { text: 'Що приготувати на сніданок?' },
    });
    return `message ${message.status()}: ${describeBackendError(await message.text())}`;
  } catch (error) {
    return `probe failed: ${String(error)}`;
  }
}
