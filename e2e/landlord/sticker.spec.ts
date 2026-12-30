import { expect, test } from '@playwright/test';
import { addRental, emailWith, linkIn, newLandlord, newVisitor, op } from './people.ts';

test('a tenant taps what broke, and the landlord hears about it at once', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId, street } = await addRental(page, 'Dana Ruiz');
  await op(page, 'create_sticker', { propertyId, emergencyPhone: '512-555-0100' });
  await page.goto(`/properties/${propertyId}/stickers`);
  const { clusters } = await op<{ clusters: [{ id: string }] }>(page, 'get_account');
  const [{ url }] = await op<[{ url: string }]>(page, 'list_stickers', { clusterId: clusters[0].id });

  const tenant = await newVisitor(browser);
  await tenant.goto(new URL(url).pathname);
  await tenant.getByRole('button', { name: 'Water leak' }).click();
  await tenant.getByText('From the ceiling').click();
  await expect(tenant.getByRole('radio', { name: 'It can’t wait' })).toBeChecked();
  await tenant.getByLabel('Your name').fill('Dana');
  await tenant.getByRole('button', { name: 'Send' }).click();
  await expect(tenant.getByRole('heading', { name: 'It’s on their list' })).toBeVisible();

  await page.goto(linkIn(await emailWith(street, 'it can’t wait')));
  await expect(page.getByRole('heading', { name: 'Water comes from the ceiling' })).toBeVisible();
});

test('the landlord’s photo of the valve is the first thing that a tenant sees', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId } = await addRental(page, 'Dana Ruiz');
  await page.goto(`/properties/${propertyId}/stickers`);
  await page.getByRole('button', { name: 'Make its sticker' }).click();
  await page.locator('form input[type="file"]').setInputFiles('public/demo/sink-leak.jpg');
  await expect(page.getByRole('img', { name: 'Where the water shuts off' })).toBeVisible();
  await page.getByRole('button', { name: 'Make it' }).click();
  const url = await page.getByRole('link', { name: 'See what they see' }).getAttribute('href');

  const tenant = await newVisitor(browser);
  await tenant.goto(new URL(url ?? '').pathname);
  const photo = tenant.getByRole('img', { name: 'Where the water shuts off' });
  await expect(photo).toBeVisible();
  expect(
    await photo.evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth)),
  ).toBeGreaterThan(0);
});

test('a tenant still finds the valve when the photo of it doesn’t load', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId } = await addRental(page, 'Dana Ruiz');
  await page.goto(`/properties/${propertyId}/stickers`);
  await page.getByRole('button', { name: 'Make its sticker' }).click();
  await page.locator('form input[type="file"]').setInputFiles('public/demo/sink-leak.jpg');
  await page.getByRole('button', { name: 'Make it' }).click();
  await expect(page.getByText(/Say it in words too/)).toBeVisible();
  const url = await page.getByRole('link', { name: 'See what they see' }).getAttribute('href');

  // With a service worker, requests can get past `route`.
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const tenant = await context.newPage();
  await tenant.route('**/api/unit/*/photos/*', (route) => route.fulfill({ status: 404, json: {} }));
  await tenant.goto(new URL(url ?? '').pathname);
  await expect(tenant.getByText('Under the kitchen sink')).toBeVisible();
  await expect(tenant.getByRole('img', { name: 'Where the water shuts off' })).toBeHidden();
});

test('a photo that the landlord leaves out again is gone', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { propertyId } = await addRental(page, 'Dana Ruiz');
  const { clusters } = await op<{ clusters: [{ id: string }] }>(page, 'get_account');
  const photos = () => op<unknown[]>(page, 'list_files', { clusterId: clusters[0].id, propertyId });
  await page.goto(`/properties/${propertyId}/stickers`);
  await page.getByRole('button', { name: 'Make its sticker' }).click();
  await page.locator('form input[type="file"]').setInputFiles('public/demo/sink-leak.jpg');
  await expect(page.getByRole('img', { name: 'Where the water shuts off' })).toBeVisible();
  expect(await photos()).toHaveLength(1);

  await page.getByRole('button', { name: 'Leave it out' }).click();
  await page.getByRole('button', { name: 'Make it' }).click();
  await expect(page.getByRole('link', { name: 'See what they see' })).toBeVisible();
  await expect.poll(photos).toHaveLength(0);
});
