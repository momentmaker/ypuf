import { expect, test } from '@playwright/test';
import { addRental, newLandlord } from './people.ts';

test('a home can be deleted from its own page, after one question', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { street, propertyId } = await addRental(page, 'Nina Park');
  const { street: other } = await addRental(page, 'Omar Reyes');

  await page.goto(`/properties/${propertyId}`);
  await page.getByRole('button', { name: 'The house', exact: true }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('heading', { name: `Delete ${street}?` })).toBeVisible();
  await page.getByRole('button', { name: 'Delete it all' }).click();

  await page.waitForURL('/properties');
  await expect(page.getByRole('link', { name: other })).toBeVisible();
  await expect(page.getByRole('link', { name: street })).toBeHidden();
});
