import { expect, test } from '@playwright/test';
import { localDay, newLandlord, unique } from './people.ts';

/** The 15th of next month, so that the first month is never a whole one. */
function nextMonth(): string {
  const [year = 0, month = 0] = localDay().split('-').map(Number);
  const next = new Date(Date.UTC(year, month, 15));
  return next.toISOString().slice(0, 10);
}

test('a new landlord gets from an empty account to a lease', async ({ browser }) => {
  const page = await newLandlord(browser);
  const street = `${unique()} Elm St`;

  await page.getByRole('link', { name: 'Add a property' }).click();
  await page.getByLabel('Street address').fill(street);
  await page.getByLabel('City').fill('Austin');
  await page.getByLabel('ZIP code').fill('78704');
  await page.getByRole('button', { name: 'Put it on the street' }).click();
  await page.waitForURL('/');
  await expect(page.getByRole('link', { name: street }).first()).toBeVisible();

  await page.goto('/leases/new');
  await page.getByLabel('Tenant', { exact: true }).fill('Nina Park');
  await page.getByLabel('First day of the lease').fill(nextMonth());
  await page.getByLabel('Rent a month').fill('3100');
  await expect(page.getByText(/15 to \d\d comes to \$1,\d{3}\.\d\d, due on the first day\./)).toBeVisible();
  await page.getByRole('button', { name: 'Add the lease' }).click();

  await expect(page.getByRole('heading', { name: 'Nina Park' })).toBeVisible();
  await expect(page.getByText('First rent received')).toBeVisible();
});
