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

test('everything shows every page, and one tap opens it', async ({ browser }) => {
  const page = await newLandlord(browser);
  await addRental(page, 'Nina Park');
  await page.getByRole('button', { name: 'Everything' }).locator('visible=true').click();
  await page.getByRole('dialog').getByRole('link', { name: 'Repairs' }).click();
  await expect(page.getByRole('heading', { name: 'Repairs', level: 1 })).toBeVisible();
});
