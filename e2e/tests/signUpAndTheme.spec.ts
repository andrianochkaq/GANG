import { expect, test } from '@playwright/test';

import { readEmailCode } from './helpers/mailpit';
import { buildTestEmail } from './helpers/api';
import { TEST_PASSWORD } from './helpers/stack';

// Journey 1: sign up by email, confirm the code from the email, choose the
// app colour, and stay signed in after a reload.
test('a new user signs up, confirms the email and picks a colour', async ({ page, request }) => {
  const email = buildTestEmail();

  await page.goto('/login');
  await page.getByRole('tab', { name: 'Реєстрація' }).click();
  await page.getByLabel('Електронна пошта').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Зареєструватися' }).click();

  await expect(page.getByRole('heading', { name: 'Підтвердьте пошту' })).toBeVisible();
  const code = await readEmailCode(request, email);
  for (const [index, digit] of [...code].entries()) {
    await page.getByLabel(`Цифра ${index + 1}`).fill(digit);
  }
  // The code may be sent as soon as the last digit is typed.
  await page
    .getByRole('button', { name: 'Підтвердити' })
    .click({ timeout: 3_000 })
    .catch(() => undefined);

  await expect(page).toHaveURL(/\/onboarding\/color$/);
  await expect(page.getByRole('heading', { name: 'Колір застосунку' })).toBeVisible();
  await page
    .getByRole('radiogroup', { name: 'Колір застосунку' })
    .getByRole('radio')
    .nth(2)
    .check({ force: true });
  await expect(page.getByText(/^Обрано:/)).toBeVisible();
  await page.getByRole('button', { name: 'Готово' }).click();

  const nav = page.getByRole('navigation', { name: 'Основна навігація' });
  await expect(nav).toBeVisible();
  const accent = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
  );
  expect(accent).not.toBe('');

  await page.reload();
  await expect(nav).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
});
