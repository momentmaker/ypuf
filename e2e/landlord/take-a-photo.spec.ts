import { expect, type FileChooser, test } from '@playwright/test';
import { addRental, localDay, newLandlord, newVisitor, op, opens } from './people.ts';

const PHOTO = 'public/demo/sink-leak.jpg';

const isCamera = async (chooser: FileChooser): Promise<boolean> =>
  (await chooser.element().getAttribute('capture')) === 'environment';

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'a computer shows its files instead');

  test('a receipt goes from the camera to the mailbox', async ({ browser }) => {
    const page = await newLandlord(browser);
    await addRental(page, 'Dana Ruiz');
    await page.goto('/');
    await page.getByRole('button', { name: 'Everything' }).click();
    const camera = await opens(page, 'Snap a receipt');
    expect(await isCamera(camera)).toBe(true);
    await camera.setFiles(PHOTO);
    await expect(page.getByRole('heading', { name: 'Mailbox', level: 1 })).toBeVisible();
    await expect(page.getByText('1 receipt left')).toBeVisible();
  });

  test('a receipt that is already on the phone can still be picked', async ({ browser }) => {
    const page = await newLandlord(browser);
    await addRental(page, 'Dana Ruiz');
    await page.goto('/mailbox');
    expect(await isCamera(await opens(page, 'Snap a receipt'))).toBe(true);
    const saved = await opens(page, 'A saved receipt');
    expect([await isCamera(saved), saved.isMultiple()]).toEqual([false, true]);
  });

  test('a tenant shows what broke with the camera', async ({ browser }) => {
    const page = await newLandlord(browser);
    const { propertyId } = await addRental(page, 'Dana Ruiz');
    await op(page, 'create_sticker', { propertyId });
    const { clusters } = await op<{ clusters: [{ id: string }] }>(page, 'get_account');
    const [{ url }] = await op<[{ url: string }]>(page, 'list_stickers', { clusterId: clusters[0].id });

    const tenant = await newVisitor(browser);
    await tenant.goto(new URL(url).pathname);
    await tenant.getByRole('button', { name: 'Water leak' }).click();
    await tenant.getByText('From the ceiling').click();
    const camera = await opens(tenant, 'Take a photo');
    expect(await isCamera(camera)).toBe(true);
    await camera.setFiles(PHOTO);
    await expect(tenant.getByRole('img', { name: '1 of 1 to send' })).toBeVisible();
    expect(await isCamera(await opens(tenant, 'Pick saved ones'))).toBe(false);
  });

  test('each room is photographed without a menu in between', async ({ browser }) => {
    const page = await newLandlord(browser);
    const { leaseId } = await addRental(page, 'Dana Ruiz');
    await page.goto(`/leases/${leaseId}/rooms`);
    const camera = await opens(page, 'Take a photo of Kitchen at move-in');
    expect(await isCamera(camera)).toBe(true);
    await camera.setFiles(PHOTO);
    await expect(page.getByRole('img', { name: 'Kitchen at move-in' })).toBeVisible();
  });

  test('a photo that didn’t get through is still there to send again', async ({ browser }) => {
    const page = await newLandlord(browser);
    const { leaseId } = await addRental(page, 'Dana Ruiz');
    await page.goto(`/leases/${leaseId}/rooms`);
    await expect(page.getByRole('button', { name: 'Take a photo of Kitchen at move-in' })).toBeVisible();
    await page.context().setOffline(true);
    await (await opens(page, 'Take a photo of Kitchen at move-in')).setFiles(PHOTO);
    const again = page.getByRole('button', { name: 'Send 1 photo again' });
    await expect(again).toBeVisible();

    await page.context().setOffline(false);
    await again.click();
    await expect(page.getByRole('img', { name: 'Kitchen at move-in' })).toHaveCount(1);
    await expect(again).toBeHidden();
  });

  test('a receipt for an expense waits on the phone until there is a signal', async ({ browser }) => {
    const page = await newLandlord(browser);
    const { propertyId } = await addRental(page, 'Dana Ruiz', { countFrom: localDay() });
    const { clusters } = await op<{ clusters: [{ id: string }] }>(page, 'get_account');
    const { id: expenseId } = await op<{ id: string }>(page, 'create_expense', {
      clusterId: clusters[0].id,
      propertyId,
      category: 'improvement',
      vendor: 'Hill Country Windows',
      amount: '2400.00',
      spentOn: localDay(),
    });
    const receipts = () => op<unknown[]>(page, 'list_files', { clusterId: clusters[0].id, expenseId });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /receipt for “Hill Country Windows”/ })).toBeVisible();
    await page.context().setOffline(true);
    await (await opens(page, 'Snap a receipt')).setFiles(PHOTO);
    await expect(page.getByText(/1 receipt still on this device/)).toBeVisible();

    await page.context().setOffline(false);
    await expect.poll(receipts).toHaveLength(1);
    await expect(page.getByRole('heading', { name: /receipt for “Hill Country Windows”/ })).toBeHidden();
  });
});

test('a computer has one button for a receipt, and it shows the files', async ({ browser, isMobile }) => {
  test.skip(isMobile, 'a phone opens its camera');
  const page = await newLandlord(browser);
  await addRental(page, 'Dana Ruiz');
  await page.goto('/mailbox');
  expect(await isCamera(await opens(page, 'Add receipt'))).toBe(false);
  await expect(page.getByRole('button', { name: 'Snap a receipt' })).toBeHidden();
});
