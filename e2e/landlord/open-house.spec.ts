import { expect, test } from '@playwright/test';
import { addRental, newLandlord } from './people.ts';

test('the rent is noted in the room of a home, and can be taken back there', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId } = await addRental(page, 'Nina Park');
  await page.goto(`/properties/${propertyId}`);
  await page.getByRole('button', { name: 'Nina' }).click();
  const card = page.locator('.room-card');
  await expect(card.getByRole('heading', { name: 'Nina' })).toBeVisible();

  await card.getByRole('button', { name: 'It’s paid' }).click();
  await expect(card.getByText('Rent is in')).toBeVisible();
  await expect(card.getByRole('button', { name: 'It’s paid' })).toBeHidden();

  await card.getByRole('button', { name: 'Undo' }).click();
  await expect(card.getByRole('button', { name: 'It’s paid' })).toBeVisible();
});

test('late rent can still be seen and noted when the repairs don’t load', async ({ browser }) => {
  const landlord = await newLandlord(browser);
  const { propertyId } = await addRental(landlord, 'Nina Park');
  // With a service worker, requests can get past `route`.
  const context = await browser.newContext({
    storageState: await landlord.context().storageState(),
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await page.route('**/api/op/list_repairs', (route) => route.fulfill({ status: 500, json: {} }));

  await page.goto(`/properties/${propertyId}`);

  await expect(page.getByRole('heading', { name: 'Needs you' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'It’s paid' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' }).first()).toBeVisible();
});

test('everything shows every page, and one tap opens it', async ({ browser }) => {
  const page = await newLandlord(browser);
  await addRental(page, 'Nina Park');
  await page.getByRole('button', { name: 'Everything' }).locator('visible=true').click();
  await page.getByRole('dialog').getByRole('link', { name: 'Repairs' }).click();
  await expect(page.getByRole('heading', { name: 'Nothing to fix.', level: 1 })).toBeVisible();
});
