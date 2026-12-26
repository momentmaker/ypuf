import { describe, expect, it } from 'vitest';
import federal from '../laws/federal.json';
import { readSections } from '../scripts/law-text.ts';

const kept = import.meta.glob<string>('../laws/*.txt', { eager: true, query: '?raw', import: 'default' });
const sources = import.meta.glob<string>(['../src/**/*.{ts,tsx}', '!../src/shared/zh.ts'], {
  eager: true,
  query: '?raw',
  import: 'default',
});

/** Such as `texasLaw('92.024')`, "Section 92.056", "Property Code 24.0042", and "sections 41.41(a)(2) and 41.43(b)(3)". */
const CITED =
  /(?:texasLaw\('|texasPropertyCode\('|(?:[Ss]ections?|Code) )(\d+\.\d+)(?:(?:\([\w-]+\))* and (\d+\.\d+))?/g;
/** A link to a Texas law, such as "LG.250.htm#250.007". */
const LINKED = /\.htm#(\d+\.\d+)/g;
/** Such as "40 CFR 745.113", or only a link to "/title-24/section-100.204" or "/cfr/text/24/100.75". */
const FEDERAL = /(?:(\d+) CFR |title-(\d+)\/section-|cfr\/text\/(\d+)\/)(\d+\.\d+)/g;

describe('the law that ypuf keeps an eye on', () => {
  it('has every section of Texas law that ypuf names or links to', () => {
    // #given
    const watched = new Set(Object.values(kept).flatMap((file) => [...readSections(file).keys()]));

    // #when
    const named = Object.entries(sources).flatMap(([path, text]) =>
      [...text.matchAll(CITED), ...text.matchAll(LINKED)].flatMap(([, first, second]) =>
        [first, second].flatMap((number) => (number ? [{ number, path }] : [])),
      ),
    );

    // #then
    const forgotten = named.filter(({ number }) => !watched.has(number));
    expect([named.length > 20, forgotten]).toEqual([true, []]);
  });

  it('has every federal rule that ypuf names or links to', () => {
    const named = Object.values(sources).flatMap((text) =>
      [...text.matchAll(FEDERAL)].map(([, a, b, c, section]) => `${a ?? b ?? c} CFR ${section}`),
    );
    const forgotten = named.filter((one) => !(one in federal));
    expect([named.length > 3, forgotten]).toEqual([true, []]);
  });
});
