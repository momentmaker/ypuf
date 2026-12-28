import { expect, test } from '@playwright/test';
import { addRental, newLandlord } from './people.ts';

// With two homes or more, the houses once lay on top of these buttons, and a mouse couldn't reach them.
test('the answers on the home screen can be pressed with three homes', async ({ browser }) => {
  const page = await newLandlord(browser);
  for (const tenant of ['Dana Ruiz', 'Marcus Bell', 'Priya Shah']) await addRental(page, tenant);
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
