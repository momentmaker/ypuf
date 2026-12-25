import { describe, expect, it } from 'vitest';
import { type PageContent, suggestBoxes } from '../../src/client/suggest-boxes.ts';
import type { Goes } from '../../src/shared/own-papers.ts';

/** Every letter is as wide as every other. */
const measure = (words: string) => words.length;
const LETTER = 5;

const blank: PageContent = {
  width: 600,
  height: 800,
  words: [],
  rules: [],
  uprights: [],
  squares: [],
  fields: [],
};
const say = (text: string, y: number, x = 50) => ({ text, x, y, width: text.length * LETTER, size: 11 });
const page = (more: Partial<PageContent>): PageContent => ({ ...blank, ...more });
const goesOn = (...pages: PageContent[]) => suggestBoxes(pages, measure).map(({ goes }) => goes);
const known = (goes: Goes) => (goes.kind === 'text' ? (goes.fact ?? goes.label) : goes.kind);

describe('what ypuf suggests for a PDF', () => {
  it.each([
    ['This lease is between Landlord: ______________ and', 'landlords'],
    ['Tenant(s): ______________', 'tenants'],
    ['for the property at: ______________.', 'address'],
    ['Monthly rent: $__________', 'rent'],
    ['Security deposit: $__________', 'deposit'],
    ['Pet deposit: $__________', 'Pet deposit'],
    ['Lawn care is done by: ______________', 'Lawn care is done by'],
    ['Tenant’s phone: __________', 'tenantPhones'],
  ])('reads “%s”', (text, expected) => {
    expect(goesOn(page({ words: [say(text, 100)] })).map(known)).toEqual([expected]);
  });

  it('tells two lines in one sentence apart', () => {
    const words = [say('Lease begins: __________ and ends: __________', 100)];
    expect(goesOn(page({ words })).map(known)).toEqual(['startsOn', 'endsOn']);
  });

  it('puts the box where the line is', () => {
    const [box] = suggestBoxes([page({ words: [say('Rent: __________', 400)] })], measure);
    expect(box).toMatchObject({
      page: 0,
      x: Math.round((80 / 600) * 10_000),
      w: Math.round((50 / 600) * 10_000),
    });
  });

  it('knows a signature by the word under a drawn line, and whose date is beside it', () => {
    const rows = ['Tenant', 'Tenant', 'Landlord'].map((who, i) => ({ who, y: 500 + i * 40 }));
    const words = rows.flatMap(({ who, y }) => [say(who, y + 12), say('Date', y + 12, 400)]);
    const rules = rows.flatMap(({ y }) => [
      { x: 50, y, width: 250 },
      { x: 400, y, width: 120 },
    ]);
    expect(goesOn(page({ words, rules }))).toEqual([
      { kind: 'signature', who: 'tenant1' },
      { kind: 'signed_on', who: 'tenant1' },
      { kind: 'signature', who: 'tenant2' },
      { kind: 'signed_on', who: 'tenant2' },
      { kind: 'signature', who: 'landlord1' },
      { kind: 'signed_on', who: 'landlord1' },
    ]);
  });

  it('tells people who sign side by side apart, and whose date is whose', () => {
    const at = [
      { x: 50, who: 'Tenant' },
      { x: 180, who: 'Date' },
      { x: 320, who: 'Landlord' },
      { x: 450, who: 'Date' },
    ];
    const words = at.map(({ x, who }) => say(who, 512, x));
    const rules = at.map(({ x }) => ({ x, y: 500, width: 100 }));
    expect(goesOn(page({ words, rules }))).toEqual([
      { kind: 'signature', who: 'tenant1' },
      { kind: 'signed_on', who: 'tenant1' },
      { kind: 'signature', who: 'landlord1' },
      { kind: 'signed_on', who: 'landlord1' },
    ]);
  });

  it('doesn’t take a printed name for another signature', () => {
    const rows = [500, 560].flatMap((y) =>
      [
        { x: 50, who: 'Tenant signature' },
        { x: 230, who: 'Tenant printed name' },
        { x: 450, who: 'Date' },
      ].map((one) => ({ ...one, y })),
    );
    const words = rows.map(({ x, y, who }) => say(who, y + 12, x));
    const rules = rows.map(({ x, y }) => ({ x, y, width: 120 }));
    expect(goesOn(page({ words, rules }))).toEqual([
      { kind: 'signature', who: 'tenant1' },
      { kind: 'text', fact: 'tenant1', label: '' },
      { kind: 'signed_on', who: 'tenant1' },
      { kind: 'signature', who: 'tenant2' },
      { kind: 'text', fact: 'tenant2', label: '' },
      { kind: 'signed_on', who: 'tenant2' },
    ]);
  });

  it('leaves out what lies off the page, because nobody could see or save it', () => {
    const fields = [{ name: 'Crop mark', isTick: false, x: 640, y: 100, width: 40, height: 14 }];
    expect(goesOn(page({ fields }))).toEqual([]);
  });

  it('gives initials next to each other to one tenant after the other', () => {
    const words = [say('Tenant initials: ______ ______', 700)];
    expect(goesOn(page({ words }))).toEqual([
      { kind: 'initials', who: 'tenant1' },
      { kind: 'initials', who: 'tenant2' },
    ]);
  });

  it('names a box to tick after the words behind it', () => {
    const words = [say('Pets: [ ] allowed [ ] not allowed', 100)];
    expect(goesOn(page({ words }))).toEqual([
      { kind: 'tick', label: 'allowed' },
      { kind: 'tick', label: 'not allowed' },
    ]);
  });

  it('only takes the words of the same sentence', () => {
    const words = [say('Pets: [ ] not allowed. Which: ______________', 100)];
    expect(goesOn(page({ words }))).toEqual([
      { kind: 'tick', label: 'not allowed' },
      { kind: 'text', fact: null, label: 'Which' },
    ]);
  });

  it('goes by the form’s own fields where it has them', () => {
    const words = [say('Tenant: ______________', 100)];
    const fields = [{ name: 'Tenant Name', isTick: false, x: 90, y: 88, width: 80, height: 14 }];
    expect(goesOn(page({ words, fields })).map(known)).toEqual(['tenants']);
  });

  it('leaves a line alone that only underlines words, or parts the page', () => {
    const words = [say('IMPORTANT', 100)];
    const rules = [
      { x: 50, y: 102, width: 45 },
      { x: 20, y: 300, width: 560 },
    ];
    expect(goesOn(page({ words, rules }))).toEqual([]);
  });

  it('leaves the lines of a table alone', () => {
    const words = [say('Room', 100)];
    const rules = [{ x: 50, y: 110, width: 200 }];
    const uprights = [{ x: 150, y: 80, height: 90 }];
    expect(goesOn(page({ words, rules, uprights }))).toEqual([]);
  });

  it('has nothing to say about a scan', () => {
    expect(goesOn(blank)).toEqual([]);
  });
});
