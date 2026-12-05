import { expect, test } from '@playwright/test';

import { createVerifiedUser, ensureFridge, openApp, signInBrowser } from './helpers/api';

// Journey 6: write a recipe in the journal, change it, delete it.
test('a user saves, edits and deletes a recipe of the journal', async ({ page, request }) => {
  const user = await createVerifiedUser(request);
  await ensureFridge(request, user);
  await signInBrowser(page, user);
  await openApp(page, '/recipes/new');

  await page.getByLabel('Назва', { exact: true }).fill('Сирники e2e');
  await page.getByLabel('Порцій', { exact: true }).fill('2');
  await page.getByLabel('Інгредієнт 1', { exact: true }).fill('Сир кисломолочний');
  await page.getByLabel('Кількість інгредієнта 1', { exact: true }).fill('500');
  await page.getByLabel('Крок 1', { exact: true }).fill('Змішати сир з яйцем');
  await page.getByRole('button', { name: 'Зберегти рецепт' }).click();

  await expect(page).toHaveURL(/\/recipes\/[^/]+$/);
  await expect(page.getByRole('heading', { name: 'Сирники e2e' })).toBeVisible();
  await expect(page.getByText('Сир кисломолочний')).toBeVisible();
  await expect(page.getByText('Змішати сир з яйцем')).toBeVisible();

  await page.getByRole('link', { name: 'Змінити рецепт' }).click();
  await expect(page.getByRole('heading', { name: 'Зміна рецепта' })).toBeVisible();
  await page.getByLabel('Назва', { exact: true }).fill('Сирники з родзинками');
  await page.getByLabel('Крок 1', { exact: true }).fill('Додати родзинки до сиру');
  await page.getByRole('button', { name: 'Зберегти рецепт' }).click();

  await expect(page.getByRole('heading', { name: 'Сирники з родзинками' })).toBeVisible();
  await expect(page.getByText('Додати родзинки до сиру')).toBeVisible();
  await expect(page.getByText('Змішати сир з яйцем')).toHaveCount(0);

  await page.getByRole('button', { name: 'Видалити рецепт' }).click();
  // The dialog comes after the page button in the document.
  await page.getByRole('button', { name: 'Видалити рецепт' }).last().click();

  await expect(page).toHaveURL(/\/recipes$/);
  await expect(page.getByText('У щоденнику ще немає рецептів.')).toBeVisible();
});
