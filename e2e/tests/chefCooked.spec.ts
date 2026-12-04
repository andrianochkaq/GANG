import { expect, test } from '@playwright/test';

import {
  addFridgeItems,
  createVerifiedUser,
  ensureFridge,
  listFridgeItems,
  openApp,
  probeChefApi,
  signInBrowser,
} from './helpers/api';

// Journey 3: ask the AI Chef, say the dish was cooked, write the products
// off. The AI answer comes from the recorded reply in
// e2e/mock-ai/fixtures/chef_reply.json.
test('a user cooks a recipe from the AI Chef and writes off the products', async ({
  page,
  request,
}) => {
  const user = await createVerifiedUser(request);
  const fridgeId = await ensureFridge(request, user);
  await addFridgeItems(request, user, fridgeId, [
    { name: 'Яйця', quantity: '10', unit: 'pcs' },
    { name: 'Борошно', quantity: '1000', unit: 'g' },
  ]);
  await signInBrowser(page, user);
  await openApp(page, '/chef');

  await expect(page.getByText('Привітик! Що ти сьогодні хочеш поїсти?')).toBeVisible();
  await page.getByLabel('Повідомлення AI-кухарю').fill('Що приготувати на сніданок?');
  await page.getByRole('button', { name: 'Надіслати' }).click();

  // Either the recipe or an error message shows up; an error is reported with
  // its text, so a failed run says what the page showed.
  await expect(page.getByText('Яєчні млинці').or(page.getByRole('alert')).first()).toBeVisible();
  const alerts = await page.getByRole('alert').allTextContents();
  if (alerts.length > 0) {
    const probe = await probeChefApi(request, user, fridgeId);
    throw new Error(`The chat showed: ${alerts.join(' | ')}. The API said: ${probe}`);
  }
  await expect(page.getByText('Яєчні млинці')).toBeVisible();
  await expect(page.getByText('немає вдома')).toBeVisible();
  await page.getByRole('button', { name: 'Страву приготовано' }).click();

  const dialog = page.getByRole('dialog', { name: 'Ви це готували?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Списати 2 продукти' }).click();
  await expect(page.getByText('Списано 2 продукти.')).toBeVisible();

  const items = await listFridgeItems(request, user, fridgeId);
  const quantities = Object.fromEntries(items.map((item) => [item.name, Number(item.quantity)]));
  expect(quantities['Яйця']).toBe(8);
  expect(quantities['Борошно']).toBe(900);
});
