import { randomInt } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, expect, type FileChooser, type Page } from '@playwright/test';

/** Where the local email service puts what would go out. */
const MAIL = join(import.meta.dirname, '..', '..', '.cloudflare', 'tmp', 'email');

/** Tests share one database, so whatever they look for later needs a name of its own. */
export const unique = (): string => String(randomInt(100_000, 1_000_000));

/** A browser that nobody used before, at a network address of its own. Each one may only ask for a few codes a minute. */
export async function newVisitor(browser: Browser): Promise<Page> {
  const address = ['10', ...Array.from({ length: 3 }, () => randomInt(1, 255))].join('.');
  const context = await browser.newContext({ extraHTTPHeaders: { 'cf-connecting-ip': address } });
  return context.newPage();
}

/** The newest email with these words in it. */
export async function emailWith(...words: string[]): Promise<string> {
  let found: string | undefined;
  await expect
    .poll(
      () => {
        found = readdirSync(MAIL, { recursive: true, encoding: 'utf8' })
          .filter((file) => file.endsWith('.txt'))
          .map((file) => join(MAIL, file))
          .toSorted((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
          .map((file) => readFileSync(file, 'utf8'))
          .find((text) => words.every((word) => text.includes(word)));
        return found !== undefined;
      },
      { message: `an email that says ${words.join(' and ')}` },
    )
    .toBe(true);
  return found ?? '';
}

export const linkIn = (email: string): string => /https?:\S+/.exec(email)?.[0] ?? '';

/** Signs in the way a new landlord does: with a code from an email, and then their name. */
export async function newLandlord(browser: Browser, name = 'Sam Fox'): Promise<Page> {
  const page = await newVisitor(browser);
  const email = `sam${unique()}@example.com`;
  await page.goto('/sign-in');
  await page.getByLabel('Your email').fill(email);
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  const [, code = ''] = /code: (\d{6})/.exec(await emailWith(encodeURIComponent(email))) ?? [];
  await page.getByLabel('Code from the email').fill(code);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'That’s me' }).click();
  await expect(page.getByRole('link', { name: 'Add a property' })).toBeVisible();
  return page;
}

/** Skips the forms that a test isn't about. */
export async function op<Result>(page: Page, name: string, input: object = {}): Promise<Result> {
  const response = await page.request.post(`/api/op/${name}`, {
    data: input,
    headers: { origin: new URL(page.url()).origin },
  });
  const answer: unknown = await response.json();
  if (!response.ok()) throw new Error(`${name}: ${JSON.stringify(answer)}`);
  return answer as Result;
}

/** What a button opens: the camera, or what is already on the device. */
export async function opens(page: Page, name: string): Promise<FileChooser> {
  const opening = page.waitForEvent('filechooser');
  await page.getByRole('button', { name, exact: true }).click();
  return opening;
}

interface Rental {
  street: string;
  propertyId: string;
  leaseId: string;
}

/** A house with one tenant who hasn't paid since last month, so that their rent is late on any day of the year. */
export async function addRental(page: Page, tenant: string, lease: object = {}): Promise<Rental> {
  const { clusters } = await op<{ clusters: [{ id: string }] }>(page, 'get_account');
  const street = `${unique()} Elm St`;
  const place = { street, city: 'Austin', state: 'TX', zip: '78704', kind: 'single_family', yearBuilt: 1999 };
  const { id: propertyId } = await op<{ id: string }>(page, 'create_property', {
    clusterId: clusters[0].id,
    ...place,
  });
  const today = localDay();
  const lastMonth = localDay(-Number(today.slice(8)));
  const { id: leaseId } = await op<{ id: string }>(page, 'create_lease', {
    propertyId,
    tenants: [{ name: tenant, email: `${tenant.replaceAll(' ', '.').toLowerCase()}@example.com` }],
    startsOn: `${Number(today.slice(0, 4)) - 2}-01-01`,
    rent: '1850.00',
    countFrom: `${lastMonth.slice(0, 7)}-01`,
    today,
    ...lease,
  });
  return { street, propertyId, leaseId };
}

/** Today in Austin, where the tests pretend to be. */
export function localDay(daysFromNow = 0): string {
  const at = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  return at.toLocaleDateString('sv-SE', { timeZone: 'America/Chicago' });
}
