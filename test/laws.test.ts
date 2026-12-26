import { describe, expect, it } from 'vitest';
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

describe('the law that ypuf keeps an eye on', () => {
  it('has every section that ypuf names', () => {
    // #given
    const watched = new Set(Object.values(kept).flatMap((file) => [...readSections(file).keys()]));

    // #when
    const cited = Object.entries(sources).flatMap(([path, text]) =>
      [...text.matchAll(CITED)].flatMap(([, first, second]) =>
        [first, second].flatMap((number) => (number ? [`${number} in ${path}`] : [])),
      ),
    );

    // #then
    const forgotten = cited.filter((one) => !watched.has(one.split(' ')[0] ?? ''));
    expect([cited.length > 20, forgotten]).toEqual([true, []]);
  });
});
