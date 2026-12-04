import { devices, expect, test } from '@playwright/test';

import { createVerifiedUser, ensureFridge, openApp, signInBrowser } from './helpers/api';

// The token is the last part of the link shown in the list of working links.
const JOIN_LINK_PATTERN = /\/join\/([^\s/?#]+)/;

// Journey 5: the owner makes an invitation link, a guest follows it and asks
// to join, the owner approves, and the waiting guest page notices by itself.
test('a guest joins a fridge by an invitation link and the owner approves', async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  const owner = await createVerifiedUser(request);
  await ensureFridge(request, owner);
  await signInBrowser(page, owner);
  await openApp(page, '/profile/members');

  // Wait until the members are loaded: a click while the screen is still
  // swapping its placeholder for the cards can be lost.
  await expect(page.getByText(/Користуються холодильником · 1/)).toBeVisible();
  await page.getByRole('button', { name: 'Створити посилання' }).click();
  // Either the link or an error message shows up; an error is reported with
  // its text, so a failed run says what the page showed.
  const link = page.getByText(JOIN_LINK_PATTERN).first();
  await expect(link.or(page.getByRole('alert').first())).toBeVisible();
  expect(await page.getByRole('alert').allTextContents()).toEqual([]);
  const linkText = await link.textContent();
  const token = JOIN_LINK_PATTERN.exec(linkText ?? '')?.[1];
  if (!token) throw new Error('The new invitation link did not show up.');

  // The guest is a second person: own browser context, own session.
  const guestContext = await browser.newContext({
    ...devices['Pixel 7'],
    baseURL,
    locale: 'uk-UA',
  });
  try {
    const guestPage = await guestContext.newPage();
    const guest = await createVerifiedUser(request);
    await signInBrowser(guestPage, guest);
    await openApp(guestPage);

    await guestPage.goto(`/join/${token}`);
    await expect(
      guestPage.getByRole('heading', { name: 'Вас запрошують до холодильника' }),
    ).toBeVisible();
    await guestPage.getByRole('button', { name: 'Приєднатися' }).click();
    await expect(guestPage.getByRole('heading', { name: 'Очікуємо підтвердження' })).toBeVisible();

    await openApp(page, '/profile/members');
    await expect(page.getByRole('heading', { name: /на приєднання$/ })).toBeVisible();
    await page.getByRole('button', { name: /^Підтвердити запит:/ }).click();
    await expect(page.getByText(/Користуються холодильником · 2/)).toBeVisible();

    // The waiting page asks again every few seconds and shows the answer.
    await expect(guestPage.getByRole('heading', { name: /^Ви в холодильнику/ })).toBeVisible({
      timeout: 30_000,
    });
    await expect(guestPage.getByRole('link', { name: 'До холодильників' })).toBeVisible();
  } finally {
    await guestContext.close();
  }
});
