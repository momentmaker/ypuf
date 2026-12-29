import { expect, type Page, test } from '@playwright/test';
import { addRental, emailWith, linkIn, newLandlord, newVisitor, op } from './people.ts';

async function sign(page: Page, name: string): Promise<void> {
  await page.getByLabel('Type your full name').fill(name);
  const pad = page.getByLabel('Draw your signature here');
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error('There is no place to draw');
  await page.mouse.move(box.x + 40, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 30, { steps: 5 });
  await page.mouse.move(box.x + 140, box.y + 70, { steps: 5 });
  await page.mouse.up();
  await page.getByLabel('I agree to sign this on a screen').check();
  await page.getByRole('button', { name: 'Sign', exact: true }).click();
}

test('a paper goes out by email, and everyone signs it', async ({ browser }) => {
  const page = await newLandlord(browser);
  const { street, leaseId } = await addRental(page, 'Nina Park');
  const { clusters } = await op<{ clusters: [{ id: string }] }>(page, 'get_account');

  await page.goto(`/papers/pets?cluster=${clusters[0].id}&lease=${leaseId}`);
  await page.getByRole('button', { name: 'I understand' }).click();
  await page.getByLabel('The pets').fill('Dog, beagle, Biscuit, 4 years, 25 pounds');
  for (const amount of ['More deposit', 'One-time fee', 'Pet rent a month']) {
    await page.getByLabel(amount).fill('0');
  }
  await page.getByRole('button', { name: 'Send it to sign' }).click();
  await page.getByRole('button', { name: 'Send it to Nina' }).click();
  await expect(page.getByText('Hasn’t signed yet')).toBeVisible();

  const tenant = await newVisitor(browser);
  await tenant.goto(linkIn(await emailWith('Hi Nina', street)));
  await expect(tenant.getByText('Biscuit')).toBeVisible();
  await sign(tenant, 'Nina Park');
  await expect(tenant.getByRole('heading', { name: 'Thank you. You’ve signed' })).toBeVisible();

  await page.reload();
  await sign(page, 'Sam Fox');
  await expect(page.getByRole('link', { name: 'Open the signed PDF' })).toBeVisible();
  await tenant.reload();
  await expect(tenant.getByRole('heading', { name: 'Everyone has signed' })).toBeVisible();

  await page.getByRole('link', { name: 'Photos and papers' }).click();
  await expect(page.getByRole('link', { name: /^Pet agreement, .* signed .*pdf/ })).toBeVisible();
});
