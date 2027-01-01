import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { addRental, codeIn, emailWith, newLandlord, newVisitor, op, opens, unique } from './people.ts';

const PUBLIC = join(import.meta.dirname, '..', '..', 'public');
const RECEIPT = join(PUBLIC, 'preview.jpg');
const SERVICE_WORKER = join(PUBLIC, 'sw.js');

/** The same landlord without a service worker, because with one, requests can get past `route`. */
async function withoutWorker(browser: Browser, landlord: Page): Promise<Page> {
  const storageState = await landlord.context().storageState();
  const context = await browser.newContext({ storageState, serviceWorkers: 'block' });
  return context.newPage();
}

/** What only a real iPhone has: it says whether somebody opened ypuf from its icon. */
const asIphone = (page: Page, isFromIcon: boolean) =>
  page.addInitScript(
    (standalone) => Object.defineProperty(navigator, 'standalone', { value: standalone }),
    isFromIcon,
  );

/** A browser that says yes to notifications, without the company behind it. */
async function withNotifications(page: Page): Promise<object[]> {
  const asked: object[] = [];
  let isOn = false;
  await page.addInitScript(() => {
    const here = {
      endpoint: 'https://web.push.apple.com/a-phone',
      options: {},
      toJSON: () => ({ endpoint: here.endpoint, keys: { p256dh: 'public', auth: 'secret' } }),
      unsubscribe: async () => {
        sessionStorage.removeItem('subscribed');
        return true;
      },
    };
    const pushManager = {
      getSubscription: async () => (sessionStorage.getItem('subscribed') ? here : null),
      subscribe: async () => {
        sessionStorage.setItem('subscribed', 'yes');
        return here;
      },
    };
    const registration = { pushManager };
    const answer = () => sessionStorage.getItem('allowed') ?? 'default';
    Object.assign(window, {
      PushManager: class {},
      Notification: {
        get permission() {
          return answer();
        },
        requestPermission: async () => {
          sessionStorage.setItem('allowed', 'granted');
          return 'granted';
        },
      },
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: async () => registration,
        getRegistration: async () => registration,
        ready: Promise.resolve(registration),
      },
    });
  });
  await page.route('**/api/op/get_notifications', (route) =>
    route.fulfill({ json: { publicKey: 'key', isOn } }),
  );
  await page.route('**/api/op/turn_o*_notifications', async (route) => {
    isOn = route.request().url().includes('turn_on');
    asked.push(route.request().postDataJSON());
    await route.fulfill({ json: { isOn } });
  });
  return asked;
}

test('offers its icon after the first receipt, shows where to tap, and never asks again', async ({
  browser,
}, { project }) => {
  test.skip(project.name !== 'phone', 'A computer has no home screen');
  const page = await newLandlord(browser);
  await asIphone(page, false);
  await addRental(page, 'Nora Quill');
  const offer = page.getByRole('complementary', { name: 'For your phone' });

  await page.goto('/mailbox');
  await expect(page.getByRole('button', { name: 'Snap a receipt' })).toBeVisible();
  await expect(offer).toBeHidden();
  await (await opens(page, 'Snap a receipt')).setFiles(RECEIPT);
  await offer.getByRole('button', { name: 'Show me how' }).click();
  await expect(page.getByText('Tap the three dots, then Share.')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(offer).toBeHidden();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Snap a receipt' })).toBeVisible();
  await expect(offer).toBeHidden();
  await page.goto('/settings');
  await expect(page.getByText('Tap the three dots, then Share.')).toBeVisible();
});

test('signs in from the icon with a code, also when the phone starts ypuf again in between', async ({
  browser,
}, { project }) => {
  test.skip(project.name !== 'phone', 'A computer has no home screen');
  const page = await newVisitor(browser);
  await asIphone(page, true);
  const email = `icon${unique()}@example.com`;

  await page.goto('/');
  await page.getByLabel('Your email').fill(email);
  await page.getByRole('button', { name: 'Send the code' }).click();
  await expect(page.getByText(`We sent a code to ${email}. Type it here.`)).toBeVisible();
  const message = await emailWith(email);
  expect(message).not.toContain('http');

  await page.goto('/');
  await page.getByLabel('Code from the email').fill(codeIn(message));
  await expect(page.getByLabel('Your name')).toBeVisible();
});

test('goes on the home screen with one tap where the browser can do that', async ({ browser }, {
  project,
}) => {
  test.skip(project.name !== 'phone', 'A computer has no home screen');
  const page = await newLandlord(browser);
  await addRental(page, 'Nora Quill');
  await page.goto('/mailbox');
  await page.evaluate(() => {
    const offer = Object.assign(new Event('beforeinstallprompt'), {
      prompt: async () => document.body.setAttribute('data-asked', 'yes'),
    });
    window.dispatchEvent(offer);
  });

  await (await opens(page, 'Snap a receipt')).setFiles(RECEIPT);
  const offer = page.getByRole('complementary', { name: 'For your phone' });
  await offer.getByRole('button', { name: 'Add it' }).click();

  await expect(page.locator('body')).toHaveAttribute('data-asked', 'yes');
  await expect(offer).toBeHidden();
});

test('says what went wrong when a phone that said yes still can’t get any', async ({ browser }, {
  project,
}) => {
  test.skip(project.name !== 'phone', 'The offer is only for a home screen');
  const page = await withoutWorker(browser, await newLandlord(browser));
  await asIphone(page, true);
  await withNotifications(page);
  await page.route('**/api/op/turn_on_notifications', (route) =>
    route.fulfill({
      status: 503,
      json: { error: { code: 'unavailable', message: 'Try again in a minute.' } },
    }),
  );

  // The houses only show up after the tap.
  let showHouses = () => {};
  const isTime = new Promise<void>((resolve) => {
    showHouses = resolve;
  });
  await page.route('**/api/op/get_home', async (route) => {
    await isTime;
    await route.continue();
  });

  await page.goto('/');
  const offer = page.getByRole('complementary', { name: 'For your phone' });
  await offer.getByRole('button', { name: 'Turn on' }).click();
  await expect(offer.getByText('Try again in a minute.')).toBeVisible();
  showHouses();
  await expect(page.getByRole('link', { name: 'Add a property' })).toBeVisible();
  await expect(offer.getByText('Try again in a minute.')).toBeVisible();

  // Settings has the same switch, so the card is done once somebody went there.
  await page.getByRole('button', { name: 'Everything' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('switch', { name: /Tells you on this phone/ })).toBeVisible();
  await page.getByRole('link', { name: 'Money' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(offer).toBeHidden();
});

test('doesn’t come between an owner and an AI that wants in, and takes a no for good', async ({ browser }, {
  project,
}) => {
  test.skip(project.name !== 'phone', 'The offer is only for a home screen');
  const page = await withoutWorker(browser, await newLandlord(browser));
  await asIphone(page, true);
  await withNotifications(page);
  const offer = page.getByRole('complementary', { name: 'For your phone' });

  await page.goto('/connect');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(offer).toBeHidden();
  await page.goto('/');
  await offer.getByRole('button', { name: 'Not now' }).click();
  await page.reload();
  await expect(page.getByRole('link', { name: 'Add a property' })).toBeVisible();
  await expect(offer).toBeHidden();
});

test('offers notifications from the icon, and turns them off in Settings', async ({ browser }, {
  project,
}) => {
  test.skip(project.name !== 'phone', 'The offer is only for a home screen');
  const page = await withoutWorker(browser, await newLandlord(browser));
  await asIphone(page, true);
  const asked = await withNotifications(page);

  await page.goto('/');
  const offer = page.getByRole('complementary', { name: 'For your phone' });
  await offer.getByRole('button', { name: 'Turn on' }).click();
  await expect(offer).toBeHidden();
  expect(asked).toMatchObject([{ endpoint: 'https://web.push.apple.com/a-phone', authSecret: 'secret' }]);

  await page.goto('/settings');
  const onThisPhone = page.getByRole('switch', { name: /Tells you on this phone/ });
  await expect(onThisPhone).toBeChecked();
  await onThisPhone.click();
  await expect(onThisPhone).not.toBeChecked();
  expect(asked.at(-1)).toEqual({ endpoint: 'https://web.push.apple.com/a-phone' });
});

test('waits until the company behind a new browser knows it', async ({ browser }, { project }) => {
  test.skip(project.name !== 'phone', 'One kind of browser is enough');
  const page = await withoutWorker(browser, await newLandlord(browser));
  await asIphone(page, true);
  const asked = await withNotifications(page);
  let isKnown = false;
  await page.route('**/api/op/turn_on_notifications', async (route) => {
    if (isKnown) return route.fallback();
    isKnown = true;
    await route.fulfill({ status: 409, json: { error: { code: 'conflict', message: 'Not known yet.' } } });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Turn on' }).click();

  await expect(page.getByRole('complementary', { name: 'For your phone' })).toBeHidden();
  expect(asked).toHaveLength(1);
});

test('stays on when signing out fails, and is off once it works', async ({ browser }, { project }) => {
  test.skip(project.name !== 'phone', 'One kind of browser is enough');
  const page = await withoutWorker(browser, await newLandlord(browser));
  await asIphone(page, true);
  await withNotifications(page);
  const isSubscribed = () => page.evaluate(() => sessionStorage.getItem('subscribed') !== null);
  await page.goto('/');
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect.poll(isSubscribed).toBe(true);

  await page.route('**/api/auth/sign-out', (route) => route.abort());
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('Can’t reach ypuf.')).toBeVisible();
  expect(await isSubscribed()).toBe(true);

  await page.unroute('**/api/auth/sign-out');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Your email')).toBeVisible();
  expect(await isSubscribed()).toBe(false);
});

test('ends for whoever signed out, also when the answer to that got lost', async ({ browser }, {
  project,
}) => {
  test.skip(project.name !== 'phone', 'One kind of browser is enough');
  const page = await withoutWorker(browser, await newLandlord(browser));
  await asIphone(page, true);
  await withNotifications(page);
  const isSubscribed = () => page.evaluate(() => sessionStorage.getItem('subscribed') !== null);
  await page.goto('/');
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect.poll(isSubscribed).toBe(true);

  await page.route('**/api/auth/sign-out', async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('Can’t reach ypuf.')).toBeVisible();
  await page.reload();

  await expect(page.getByLabel('Your email')).toBeVisible();
  await expect.poll(isSubscribed).toBe(false);
});

test('a receipt arrives once, also when the phone has no room to remember anything', async ({ browser }, {
  project,
}) => {
  test.skip(project.name !== 'phone', 'A computer remembers nothing about it');
  const page = await newLandlord(browser);
  await addRental(page, 'Nora Quill');
  await page.addInitScript(() => {
    const keep = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'ypuf.took-receipt') throw new DOMException('Full', 'QuotaExceededError');
      keep.call(this, key, value);
    };
  });
  await page.goto('/mailbox');
  await (await opens(page, 'Snap a receipt')).setFiles(RECEIPT);
  await expect
    .poll(
      async () =>
        (await op<{ mailbox: { unfiledReceipts: number } }>(page, 'get_home')).mailbox.unfiledReceipts,
    )
    .toBe(1);
  await expect(page.getByRole('dialog', { name: 'Add receipt' })).toBeHidden();
});

test('says why an iPhone’s browser can’t turn them on', async ({ browser }, { project }) => {
  test.skip(project.name !== 'phone', 'Only an iPhone needs the icon first');
  const page = await newLandlord(browser);
  await asIphone(page, false);
  await page.addInitScript(() => {
    for (const name of ['Notification', 'PushManager']) Reflect.deleteProperty(window, name);
  });
  await page.goto('/settings');
  await expect(page.getByText('An iPhone allows this only from the icon on your home screen')).toBeVisible();
  await expect(page.getByRole('switch', { name: /Tells you on this phone/ })).toBeDisabled();
});

test('shows what the server sends, and opens its page', async ({ page }) => {
  // A browser without a window crashes over a real notification, so this one only writes down what it was asked.
  const asked = await page.evaluate(
    async (code) => {
      const said: unknown[] = [];
      const listeners = new Map<string, (event: object) => void>();
      const self = {
        addEventListener: (name: string, listener: (event: object) => void) => listeners.set(name, listener),
        location: { origin: 'https://rentals.example.com' },
        registration: { showNotification: async (...what: unknown[]) => void said.push(what) },
        navigator: { setAppBadge: async (count: number) => void said.push(count) },
        clients: { openWindow: async (address: string) => void said.push(address) },
      };
      new Function('self', code)(self);
      const happen = async (name: string, event: object) => {
        const waiting: unknown[] = [];
        listeners.get(name)?.({ ...event, waitUntil: (work: unknown) => waiting.push(work) });
        await Promise.all(waiting);
      };
      const navigate = 'https://rentals.example.com/repairs/1';
      const notification = {
        title: 'Can’t wait',
        body: 'Dana at Creek',
        lang: 'en-US',
        navigate,
        app_badge: 2,
      };
      await happen('push', { data: { json: () => ({ web_push: 8030, app_badge: 2, notification }) } });
      await happen('notificationclick', {
        notification: { close: () => said.push('closed'), data: { navigate } },
      });
      return said;
    },
    readFileSync(SERVICE_WORKER, 'utf8'),
  );
  const navigate = 'https://rentals.example.com/repairs/1';
  const pictures = { icon: '/icon-192.png', badge: '/icon-one-color.png' };
  expect(asked).toEqual([
    ['Can’t wait', { body: 'Dana at Creek', lang: 'en-US', ...pictures, data: { navigate } }],
    2,
    'closed',
    navigate,
  ]);
});
