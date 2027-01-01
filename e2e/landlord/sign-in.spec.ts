import { expect, type Page, test } from '@playwright/test';
import { codeIn, emailWith, linkIn, newVisitor, unique } from './people.ts';

const newEmail = () => `door${unique()}@example.com`;
const codeField = (page: Page) => page.getByLabel('Code from the email');

async function askForLink(page: Page, email: string): Promise<void> {
  await page.getByLabel('Your email').fill(email);
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(codeField(page)).toBeVisible();
}

const codeFor = async (email: string) => codeIn(await emailWith(encodeURIComponent(email)));

test('a link that doesn’t work anymore leads to a new code', async ({ browser }) => {
  const page = await newVisitor(browser);
  const email = newEmail();
  await page.goto('/sign-in');
  await askForLink(page, email);
  const oldCode = await codeFor(email);
  const wrongCode = oldCode === '000000' ? '111111' : '000000';

  await page.goto('/');
  await page.goto(`/sign-in#${new URLSearchParams({ email, code: wrongCode })}`);
  await expect(page.getByRole('alert')).toBeVisible();
  await codeField(page).fill('12345');
  await page.getByRole('button', { name: 'Send it again' }).click();
  await expect(codeField(page)).toHaveValue('');

  await expect.poll(() => codeFor(email)).not.toBe(oldCode);
  await page.reload();
  await codeField(page).fill(await codeFor(email));
  await expect(page.getByLabel('Your name')).toBeVisible();
});

test('another email still leads to where somebody was going', async ({ browser }) => {
  const page = await newVisitor(browser);
  await page.goto('/mailbox');
  await askForLink(page, newEmail());
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Use another email' }).click();

  const email = newEmail();
  await askForLink(page, email);
  await codeField(page).fill(await codeFor(email));
  await expect(page).toHaveURL(/\/mailbox$/);
});

test('the link signs in by itself where somebody asked for it, and asks first anywhere else', async ({
  browser,
}) => {
  const [page, elsewhere] = [await newVisitor(browser), await newVisitor(browser)];
  for (const opensIn of [page, elsewhere]) {
    const email = newEmail();
    await page.goto('/sign-in');
    await askForLink(page, email);
    const link = linkIn(await emailWith(encodeURIComponent(email)));
    await opensIn.goto('/welcome');
    await opensIn.goto(link);
    if (opensIn === elsewhere) await opensIn.getByRole('button', { name: 'Yes, sign me in' }).click();
    await expect(opensIn.getByLabel('Your name')).toBeVisible();
    await opensIn.context().clearCookies();
  }
});

test('a link still works after a moment without a signal', async ({ browser }) => {
  const [page, elsewhere] = [await newVisitor(browser), await newVisitor(browser)];
  const email = newEmail();
  await page.goto('/sign-in');
  await askForLink(page, email);
  await elsewhere.goto(linkIn(await emailWith(encodeURIComponent(email))));
  const yes = elsewhere.getByRole('button', { name: 'Yes, sign me in' });
  await expect(yes).toBeVisible();

  await elsewhere.context().setOffline(true);
  await yes.click();
  await expect(elsewhere.getByRole('alert')).toBeVisible();
  await elsewhere.context().setOffline(false);
  await yes.click();
  await expect(elsewhere.getByLabel('Your name')).toBeVisible();
});

test('a refused link never asks for a code that went to another address', async ({ browser }) => {
  const page = await newVisitor(browser);
  await page.goto('/sign-in');
  await askForLink(page, newEmail());
  await page.goto('/welcome');
  await page.goto(`/sign-in#${new URLSearchParams({ email: newEmail(), code: '000000' })}`);
  await page.getByRole('button', { name: 'Yes, sign me in' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByLabel('Your email')).toBeVisible();
});
