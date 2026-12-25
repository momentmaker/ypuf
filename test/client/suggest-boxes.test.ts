import { describe, expect, it } from 'vitest';
import { canRead, looksSigned, type PageContent, suggestBoxes } from '../../src/client/suggest-boxes.ts';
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
    ['Move-in date: __________', 'startsOn'],
  ])('reads “%s”', (text, expected) => {
    expect(goesOn(page({ words: [say(text, 100)] })).map(known)).toEqual([expected]);
  });

  it.each([
    ['Current employer: ______________', 'Current employer'],
    ['Date of birth: __________', 'Date of birth'],
    ['Emergency contact phone: __________', 'Emergency contact phone'],
    ['Address: ______________', 'Address'],
    ['Repairs that Tenant asks Landlord to make: ______________', 'that Tenant asks Landlord to make'],
  ])('asks about “%s” instead of guessing wrong', (text, expected) => {
    expect(goesOn(page({ words: [say(text, 100)] })).map(known)).toEqual([expected]);
  });

  it('doesn’t take the rent of another home for this one', () => {
    const words = [say('Date moved out: __________ Rent: $__________', 100)];
    expect(goesOn(page({ words })).map(known)).toEqual(['Date moved out', 'Rent']);
  });

  it('gives the words in brackets behind a line to that line', () => {
    const words = [say('Received on __________ (date) at __________ (time)', 100)];
    expect(goesOn(page({ words })).map(known)).toEqual(['Received on (date)', 'at (time)']);
  });

  it('knows an empty line below another for more of the same', () => {
    const words = [say('Other terms:', 100)];
    const rules = [
      { x: 120, y: 101, width: 400 },
      { x: 50, y: 114, width: 470 },
    ];
    expect(goesOn(page({ words, rules })).map(known)).toEqual(['Other terms', 'Other terms, line 2']);
  });

  it('keeps boxes in tight rows from covering each other', () => {
    const words = [say('Work: __________', 100), say('Home: __________', 112)];
    const [, below] = suggestBoxes([page({ words })], measure);
    expect(below?.h).toBeLessThanOrEqual(Math.round((12 / 800) * 10_000));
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

  it('knows a signature by a longer caption, too', () => {
    const words = [say('Signature of Landlord or Agent', 512), say('Date', 512, 400)];
    const rules = [
      { x: 50, y: 500, width: 250 },
      { x: 400, y: 500, width: 120 },
    ];
    expect(goesOn(page({ words, rules }))).toEqual([
      { kind: 'signature', who: 'landlord1' },
      { kind: 'signed_on', who: 'landlord1' },
    ]);
  });

  it('doesn’t take the sentence below a line for its caption', () => {
    const words = [
      say('Other terms:', 500),
      say('Tenant agrees to give Landlord a signature on the date of any change.', 512),
    ];
    expect(goesOn(page({ words, rules: [{ x: 120, y: 501, width: 200 }] })).map(known)).toEqual([
      'Other terms',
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

  it('knows the row for initials at the bottom of a page by its short lines', () => {
    const words = [
      say('Tenants:', 760),
      say(',', 760, 133),
      say('& Landlord:', 760, 180),
      say(',', 760, 273),
    ];
    const rules = [95, 140, 238, 280].map((x) => ({ x, y: 762, width: 32 }));
    expect(goesOn(page({ words, rules }))).toEqual([
      { kind: 'initials', who: 'tenant1' },
      { kind: 'initials', who: 'tenant2' },
      { kind: 'initials', who: 'landlord1' },
      { kind: 'initials', who: 'landlord2' },
    ]);
  });

  it('asks what belongs on a short line at the bottom that isn’t for initials', () => {
    const words = [say('Number of occupants:', 740)];
    const rules = [{ x: 155, y: 741, width: 40 }];
    expect(goesOn(page({ words, rules })).map(known)).toEqual(['Number of occupants']);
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

  it('says what yes and no are about', () => {
    const words = [say('Any pets? [ ] yes [ ] no', 100)];
    expect(goesOn(page({ words })).map((goes) => 'label' in goes && goes.label)).toEqual([
      'Any pets? yes',
      'Any pets? no',
    ]);
  });

  it('tells two questions on one line apart', () => {
    const words = [say('Smoker? [ ] yes [ ] no Pets? [ ] yes [ ] no', 100)];
    expect(goesOn(page({ words })).map((goes) => 'label' in goes && goes.label)).toEqual([
      'Smoker? yes',
      'Smoker? no',
      'Pets? yes',
      'Pets? no',
    ]);
  });

  it('leaves the last answer out of the words for the line behind it', () => {
    const words = [say('Pets? [ ] yes [ ] no Which: ______________', 100)];
    expect(goesOn(page({ words })).at(-1)).toEqual({ kind: 'text', fact: null, label: 'Which' });
  });

  it('knows drawn boxes in the gaps of one piece of text', () => {
    const words = [say('Insured?      yes      no', 100)];
    const squares = [100, 145].map((x) => ({ x, y: 92, width: 8, height: 8 }));
    expect(goesOn(page({ words, squares })).map((goes) => 'label' in goes && goes.label)).toEqual([
      'Insured? yes',
      'Insured? no',
    ]);
  });

  it('knows every row of drawn boxes, and which words are whose', () => {
    const boxAt = (x: number, y: number) => [
      { x, y, height: 9 },
      { x: x + 8, y, height: 9 },
      // Its shadow.
      { x: x + 9, y: y + 1, height: 9 },
    ];
    const rows = [92, 105];
    const words = rows.flatMap((y) => [
      say('Insured?', y + 8, 50),
      say('yes', y + 8, 112),
      say('no', y + 8, 152),
    ]);
    const uprights = rows.flatMap((y) => [...boxAt(100, y), ...boxAt(140, y)]);
    expect(goesOn(page({ words, uprights })).map((goes) => 'label' in goes && goes.label)).toEqual([
      'Insured? yes',
      'Insured? no',
      'Insured? yes',
      'Insured? no',
    ]);
  });

  it('only takes the words behind the last box to tick', () => {
    const words = [say('[ ] Sign [ ] Other __________', 100)];
    expect(goesOn(page({ words }))).toEqual([
      { kind: 'tick', label: 'Sign' },
      { kind: 'tick', label: 'Other' },
      { kind: 'text', fact: null, label: 'Other' },
    ]);
  });

  it('knows a drawn box to tick before a line, too', () => {
    const words = [say('Sign', 100, 65), say('Other', 100, 125)];
    const uprights = [50, 58, 110, 118].map((x) => ({ x, y: 92, height: 9 }));
    const rules = [{ x: 155, y: 101, width: 200 }];
    expect(goesOn(page({ words, uprights, rules })).at(-1)).toEqual({
      kind: 'text',
      fact: null,
      label: 'Other',
    });
  });

  it('doesn’t mix up a line with the edge of a tick box below it', () => {
    const words = [say('Referred by', 100)];
    const rules = [
      { x: 90, y: 104, width: 9 },
      { x: 110, y: 101, width: 400 },
    ];
    expect(goesOn(page({ words, rules })).map(known)).toEqual(['Referred by']);
  });

  it('knows a box to tick that was drawn as four lines', () => {
    const uprights = [
      { x: 50, y: 92, height: 9 },
      { x: 58, y: 92, height: 9 },
    ];
    const words = [say('Paid', 100, 70)];
    expect(goesOn(page({ words, uprights }))).toEqual([{ kind: 'tick', label: 'Paid' }]);
  });

  it('goes by the form’s own fields where it has them', () => {
    const words = [say('Tenant: ______________', 100)];
    const fields = [{ name: 'Tenant Name', isTick: false, x: 90, y: 88, width: 80, height: 14 }];
    expect(goesOn(page({ words, fields })).map(known)).toEqual(['tenants']);
  });

  it.each(['Signature1', 'Signature_2', 'TenantSignature'])('has somebody sign in the field “%s”', (name) => {
    const fields = [{ name, isTick: false, x: 90, y: 88, width: 160, height: 20 }];
    expect(goesOn(page({ fields })).map(known)).toEqual(['signature']);
  });

  it('never makes a label too long to save', () => {
    const words = [say(`Terms${'.'.repeat(120)}`, 100, 0), say(`(${'x'.repeat(28)})`, 100, 890)];
    const rules = [
      { x: 640, y: 101, width: 240 },
      { x: 640, y: 114, width: 240 },
    ];
    const labels = goesOn(page({ width: 1200, words, rules })).map(known);
    expect([
      labels.length,
      labels.every((label) => label.length <= 100),
      labels[1]?.endsWith(', line 2'),
    ]).toEqual([2, true, true]);
  });

  it('goes on with the line right above, not with the last one in the row', () => {
    const words = [say('Name:', 100), say('Age:', 100, 350)];
    const rules = [
      { x: 80, y: 101, width: 200 },
      { x: 375, y: 101, width: 100 },
      { x: 80, y: 117, width: 200 },
      { x: 375, y: 117, width: 100 },
    ];
    expect(goesOn(page({ words, rules })).map(known)).toEqual(['Name', 'Age', 'Name, line 2', 'Age, line 2']);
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

  it('leaves a table alone that was drawn row by row', () => {
    const rows = [100, 114, 128, 142];
    const words = [say('Room', 111, 55), say('Condition', 111, 205)];
    const rules = rows.map((y) => ({ x: 50, y, width: 300 }));
    const uprights = rows.slice(0, -1).flatMap((y) => [50, 200, 350].map((x) => ({ x, y, height: 14 })));
    expect(goesOn(page({ words, rules, uprights }))).toEqual([]);
  });

  it('leaves lines alone that are filled in already', () => {
    const words = [
      say('Landlord:', 100),
      say('Sam Rivera', 97, 180),
      say('Rent: ______________', 200),
      say('1850', 197, 100),
    ];
    const rules = [{ x: 100, y: 102, width: 300 }];
    expect(goesOn(page({ words, rules }))).toEqual([]);
  });

  it('joins a line that was drawn in pieces', () => {
    const words = [say('Tenants:', 100)];
    const rules = [
      { x: 100, y: 101, width: 40 },
      { x: 141, y: 101, width: 60 },
    ];
    const boxes = suggestBoxes([page({ words, rules })], measure);
    expect(boxes.map(({ x, w }) => [x, w])).toEqual([
      [Math.round((100 / 600) * 10_000), Math.round((101 / 600) * 10_000)],
    ]);
  });

  describe('when the PDF doesn’t say which letters its words have', () => {
    const lost = (letters: number) => '\ufffd'.repeat(letters);

    it('finds the lines, and leaves it to the owner what goes there', () => {
      const words = [say(lost(9), 100)];
      const rules = [{ x: 100, y: 102, width: 400 }];
      expect(goesOn(page({ words, rules }))).toEqual([{ kind: 'text', fact: null, label: '' }]);
    });

    it('still knows the row for initials, with the landlord behind the longer words', () => {
      const words = [
        say(lost(8), 760),
        say(lost(1), 760, 133),
        say(lost(12), 760, 180),
        say(lost(1), 760, 273),
      ];
      const rules = [95, 140, 245, 283].map((x) => ({ x, y: 762, width: 32 }));
      expect(goesOn(page({ words, rules })).map((goes) => 'who' in goes && goes.who)).toEqual([
        'tenant1',
        'tenant2',
        'landlord1',
        'landlord2',
      ]);
    });

    it('doesn’t take the spaces on an empty line for writing', () => {
      const space = (x: number) => ({ text: lost(1), x, y: 100, width: 3, size: 11 });
      const words = [say(lost(10), 100), space(130), space(180), space(230)];
      expect(goesOn(page({ words, rules: [{ x: 97, y: 102, width: 300 }] }))).toHaveLength(1);
    });

    it('doesn’t take an underlined heading for a line', () => {
      const words = [say(lost(20), 100)];
      expect(goesOn(page({ words, rules: [{ x: 50, y: 102, width: 100 }] }))).toEqual([]);
    });

    it('says so', () => {
      const pages = (text: string) => [page({ words: [say(text, 100)] })];
      const read = [canRead(pages(lost(40))), canRead(pages('This lease is between')), canRead([blank])];
      expect(read).toEqual([false, true, true]);
    });
  });

  it.each([
    ['Audit Trail', true],
    ['Envelope ID: 1234', true],
    ['DocuSign Envelope ID: 1234', true],
    ['Lease - Final Audit Report', true],
    ['certificate of completion to Owner by __________', false],
    ['Owner keeps an audit report', false],
    ['Tenant signature', false],
  ])('knows from “%s” whether somebody signed it already', (text, expected) => {
    expect(looksSigned([page({ words: [say(text, 40)] })])).toBe(expected);
  });

  it('leaves the pages alone that a service for signing added', () => {
    const words = [say('Audit Trail', 40), say('Signed', 100)];
    expect(goesOn(page({ words, rules: [{ x: 90, y: 102, width: 200 }] }))).toEqual([]);
  });

  it('has nothing to say about a scan', () => {
    expect(goesOn(blank)).toEqual([]);
  });
});
