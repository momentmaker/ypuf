import { type Browser, expect, type Page, test } from '@playwright/test';
import { addRental, newLandlord } from './people.ts';

async function landlordWithThreeHomes(browser: Browser): Promise<Page> {
  const page = await newLandlord(browser);
  for (const tenant of ['Dana Ruiz', 'Marcus Bell', 'Priya Shah']) await addRental(page, tenant);
  return page;
}

// With two homes or more, the houses once lay on top of these buttons, and a mouse couldn't reach them.
test('the answers on the home screen can be pressed with three homes', async ({ browser }) => {
  const page = await landlordWithThreeHomes(browser);
  await page.goto('/');
  const question = page.locator('.ask').getByRole('heading');
  const [first = ''] = (await question.innerText()).split(' ');

  await page.getByRole('button', { name: 'It’s paid' }).click();
  await expect(page.getByText('Rent is in')).toBeVisible();
  await expect(question).not.toContainText(first);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(question).toContainText(first);

  await page.getByRole('button', { name: 'Tomorrow' }).click();
  await expect(page.getByText('Put off until tomorrow')).toBeVisible();
  await expect(question).not.toContainText(first);
});

test('taking an answer back doesn’t wait for the weather service', async ({ browser }) => {
  const landlord = await landlordWithThreeHomes(browser);
  // With a service worker, requests can get past `route`.
  const context = await browser.newContext({
    storageState: await landlord.context().storageState(),
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await page.route('**/api/op/get_weather', () => {});
  await page.goto('/');
  const question = page.locator('.ask').getByRole('heading');
  const [first = ''] = (await question.innerText()).split(' ');
  await page.getByRole('button', { name: 'It’s paid' }).click();
  await expect(question).not.toContainText(first);

  await page.getByRole('button', { name: 'Undo' }).click();

  await expect(question).toContainText(first);
});
