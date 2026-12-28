import { expect, test } from '@playwright/test';
import { addRental, emailWith, linkIn, newLandlord, newVisitor, op } from './people.ts';

test('a tenant reports a leak from the sticker, and the landlord hears about it at once', async ({
  browser,
}) => {
  const page = await newLandlord(browser);
  const { propertyId, street } = await addRental(page, 'Dana Ruiz');
  await op(page, 'create_sticker', { propertyId, emergencyPhone: '512-555-0100' });
  await page.goto(`/properties/${propertyId}/stickers`);
  const { clusters } = await op<{ clusters: [{ id: string }] }>(page, 'get_account');
  const [{ url }] = await op<[{ url: string }]>(page, 'list_stickers', { clusterId: clusters[0].id });

  const tenant = await newVisitor(browser);
  await tenant.goto(new URL(url).pathname);
  await tenant.getByLabel('What’s wrong?').fill('Water under the sink');
  await tenant.getByLabel('No. It’s water, heat, power, or not safe').check();
  await tenant.getByLabel('Your name').fill('Dana');
  await tenant.getByRole('button', { name: 'Send' }).click();
  await expect(tenant.getByRole('heading', { name: 'It’s on their list' })).toBeVisible();

  await page.goto(linkIn(await emailWith(street, 'it can’t wait')));
  await expect(page.getByRole('heading', { name: 'Water under the sink' })).toBeVisible();
});
