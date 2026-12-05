import { expect, test } from '@playwright/test';

import { createVerifiedUser, ensureFridge, openApp, signInBrowser } from './helpers/api';

// A 1 x 1 PNG: the recognition itself is the recorded answer in
// e2e/mock-ai/fixtures/receipt_lines.json, so the picture can be tiny.
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

// Journey 4: photograph a receipt, check the lines, add them to the fridge.
test('a user adds products from a receipt photo', async ({ page, request }) => {
  const user = await createVerifiedUser(request);
  await ensureFridge(request, user);
  await signInBrowser(page, user);
  await openApp(page, '/fridge/receipt');

  await page.locator('input[type="file"]:not([capture])').setInputFiles({
    name: 'receipt.png',
    mimeType: 'image/png',
    buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
  });

  await expect(page.getByText('Розпізнано 2 продукти')).toBeVisible({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Додати 2 продукти' }).click();

  await openApp(page, '/fridge');
  await expect(page.getByText('Молоко 2,5%').first()).toBeVisible();
  await expect(page.getByText('Помідори').first()).toBeVisible();
});
