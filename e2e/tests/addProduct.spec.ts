import { expect, test } from '@playwright/test';

import { createVerifiedUser, ensureFridge, openApp, signInBrowser } from './helpers/api';

// Journey 2: add a product by hand and find it in the fridge.
test('a user adds a product to the fridge by hand', async ({ page, request }) => {
  const user = await createVerifiedUser(request);
  await ensureFridge(request, user);
  await signInBrowser(page, user);
  await openApp(page, '/fridge/add');

  await page.getByLabel('Назва', { exact: true }).fill('Йогурт грецький');
  await page.getByLabel(/^Кількість/).fill('500');
  await page.getByRole('button', { name: 'Тиждень' }).click();
  await page.getByRole('button', { name: 'Додати в холодильник' }).click();

  await openApp(page, '/fridge');
  await expect(page.getByText('Йогурт грецький').first()).toBeVisible();
});
