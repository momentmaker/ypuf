import { randomInt } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';

/** Long enough for every page. Each one is looked at once, so it grows with ypuf. */
const TIME_FOR_ALL = 240_000;

/** Two addresses that only differ in an id, a year, or the code behind a QR code are the same page. */
const kindOf = (path: string): string =>
  path
    .replace(/\/[0-9a-f-]{36}(?=\/|$)/g, '/:id')
    .replace(/\/\d{4}(?=\/|$)/g, '/:year')
    .replace(/^\/(unit|home)\/[^/]+/, '/$1/:code');

/** Where the links on this page lead inside ypuf. */
const linksOn = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('a[href]')]
      .map((link) => new URL((link as HTMLAnchorElement).href))
      .filter(({ protocol, origin }) => protocol !== 'blob:' && origin === location.origin)
      .filter(({ pathname }) => !/^\/(api|agent)|\.\w+$/.test(pathname))
      .map(({ pathname }) => pathname),
  );

/** Everything to press or type in that something else lies on top of, so that a mouse or a finger can't get to it. */
const coveredOn = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    for (const fold of document.querySelectorAll('main details')) fold.setAttribute('open', '');
    for (const drawer of document.querySelectorAll('main .drawer')) drawer.removeAttribute('hidden');
    const isHidden = (one: Element) =>
      one.closest('[aria-hidden=true], [inert]') !== null ||
      (one as HTMLElement).tabIndex === -1 ||
      !one.checkVisibility({ visibilityProperty: true });
    const isPartOf = (one: Element, top: Element) => one.contains(top) || top.contains(one);
    return [...document.querySelectorAll('a, button, input:not([type=file]), select, textarea, summary')]
      .filter((one) => !isHidden(one) && !(one as HTMLButtonElement).disabled)
      .flatMap((one) => {
        one.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const box = [...one.getClientRects()].find(({ width, height }) => width > 0 && height > 0);
        if (!box) return [];
        const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        const labels = [...((one as HTMLInputElement).labels ?? [])];
        if (top && [one, ...labels].some((mine) => isPartOf(mine, top))) return [];
        const name = one.getAttribute('aria-label') ?? one.textContent ?? '';
        return [
          `${name.trim() || one.outerHTML.slice(0, 80)} is under ${top?.outerHTML.slice(0, 80) ?? 'nothing'}`,
        ];
      });
  });

test('every page opens without an error, and nothing on it is covered', async ({ page }) => {
  test.setTimeout(TIME_FOR_ALL);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`${page.url()}: ${error.message}`));

  await page.goto('/');
  const { origin } = new URL(page.url());
  // Each address may only start over so often, and whoever tries the demo on this computer uses up its own.
  const address = ['10', ...Array.from({ length: 3 }, () => randomInt(1, 255))].join('.');
  const opened = await page.request.post('/api/demo', {
    data: {},
    headers: { origin, 'cf-connecting-ip': address },
  });
  expect(opened.ok()).toBe(true);
  const waiting = ['/', '/more'];
  const seen = new Set(waiting.map(kindOf));
  for (let path = waiting.shift(); path !== undefined; path = waiting.shift()) {
    const here = path;
    await test.step(here, async () => {
      await page.goto(here);
      await expect(page.locator('h1, h2').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect.soft(await coveredOn(page), here).toEqual([]);
      const isTooWide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      expect.soft(isTooWide, `${here} is wider than the screen`).toBe(false);
      for (const link of await linksOn(page)) {
        if (seen.has(kindOf(link))) continue;
        seen.add(kindOf(link));
        waiting.push(link);
      }
    });
  }
  expect(problems).toEqual([]);
  expect(seen.size).toBeGreaterThan(40);
});
