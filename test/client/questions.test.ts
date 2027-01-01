import { describe, expect, it } from 'vitest';
import type { Home, HomeProperty, Need, PageNeed } from '../../src/shared/home.ts';
import {
  litFirst,
  mailForNow,
  questionKey,
  questionsOf,
  thingsToDo,
  waitingIn,
  withoutOffers,
} from '../../src/shared/questions.ts';

type Told = Need & { waitsUntil: string | null };

let last = 0;
const nextId = () => `n${++last}`;
const tax = (amount: string | null, more = {}): Told => ({
  kind: 'bill',
  id: nextId(),
  title: 'Property tax',
  amount,
  estimate: amount === null ? '9400.00' : null,
  due: '2027-01-31',
  category: 'taxes',
  isAdded: true,
  waitsUntil: null,
  ...more,
});
const page = (
  kind: PageNeed['kind'],
  more: Partial<PageNeed> & { waitsUntil?: string | null } = {},
): Told => ({
  kind,
  id: nextId(),
  recordId: 'r',
  title: 'Something',
  amount: null,
  due: null,
  since: '2026-12-20',
  waitsUntil: null,
  ...more,
});
const home = (id: string, needs: Told[], role: HomeProperty['role'] = 'admin'): HomeProperty =>
  ({ id, clusterId: 'c', role, nickname: id, street: id, needs }) as HomeProperty;
const shapeOf = (homes: HomeProperty[]) =>
  questionsOf(homes).map((question) => question.map(({ home: { id }, need }) => `${id} ${need.kind}`));

describe('a long list of homes', () => {
  const quiet = (id: string) => home(id, [tax('900.00', { waitsUntil: '2027-01-10' })]);
  const lit = (id: string) => home(id, [tax('900.00')]);

  it('starts with the ones that ask for something now', () => {
    expect(litFirst([quiet('a'), home('b', []), lit('c'), lit('d')]).map(({ id }) => id)).toEqual([
      'c',
      'd',
      'a',
      'b',
    ]);
  });
});

describe('a home on a page other than the street', () => {
  it('has no offers', () => {
    const offer = { kind: 'offer', id: 'o', waitsUntil: null } as unknown as Told;
    expect(withoutOffers(home('a', [offer, tax('900.00')])).needs.map(({ kind }) => kind)).toEqual(['bill']);
  });
});

describe('what ypuf asks', () => {
  it('is one question for the same bill at several homes', () => {
    const homes = [home('oak', [tax('9400.00')]), home('elm', [tax('8100.00')])];
    expect(shapeOf(homes)).toEqual([['oak bill', 'elm bill']]);
  });

  it('keeps bills without an amount apart, because those need typing', () => {
    const homes = [home('oak', [tax(null)]), home('elm', [tax('8100.00')]), home('ash', [tax(null)])];
    expect(shapeOf(homes)).toEqual([['oak bill', 'ash bill'], ['elm bill']]);
  });

  it('stays the same question while its bills get paid one by one', () => {
    // #given
    const [first, second] = [tax('9400.00'), tax('8100.00')];
    const keysOf = (homes: HomeProperty[]) => questionsOf(homes).map(questionKey);
    // #when
    const before = keysOf([home('oak', [first]), home('elm', [second])]);
    const after = keysOf([home('oak', []), home('elm', [second])]);
    // #then
    expect(after).toEqual(before);
  });

  it('is one question for people who want the same home, and not for ones who want another', () => {
    const homes = [
      home('oak', [page('application'), page('application')]),
      home('elm', [page('application')]),
    ];
    expect(shapeOf(homes)).toEqual([['oak application', 'oak application'], ['elm application']]);
  });

  it('keeps people apart who want different units of one building', () => {
    const [a, c] = ['A', 'C'].map((unit) => page('application', { unit }));
    expect(shapeOf([home('oak', [a, c] as Told[])])).toEqual([['oak application'], ['oak application']]);
  });

  it.each(['rent', 'repair', 'signing', 'hearing'] as const)(
    'never puts two of these together: %s',
    (kind) => {
      expect(shapeOf([home('oak', [page(kind), page(kind)])])).toHaveLength(2);
    },
  );

  it('puts leases that end together, and leaves other deadlines alone', () => {
    const ends = () => page('deadline', { about: 'lease_end', due: '2027-02-12', since: null });
    const deposit = page('deadline', { about: 'deposit', due: '2027-01-02', since: null });
    expect(shapeOf([home('oak', [ends(), deposit]), home('elm', [ends()])])).toEqual([
      ['oak deadline'],
      ['oak deadline', 'elm deadline'],
    ]);
  });

  it('starts with what is most urgent, wherever it is', () => {
    const homes = [
      home('oak', [page('application', { due: '2027-01-02', since: null })]),
      home('elm', [page('rent', { due: '2026-12-14', since: null })]),
    ];
    expect(shapeOf(homes)).toEqual([['elm rent'], ['oak application']]);
  });

  it('leaves out what can wait, which comes back in the order of its days', () => {
    const homes = [
      home('oak', [tax(null, { waitsUntil: '2027-01-17' }), page('repair')]),
      home('elm', [page('deadline', { waitsUntil: '2026-12-30' })]),
    ];
    expect([shapeOf(homes), waitingIn(homes).map(({ need }) => need.waitsUntil)]).toEqual([
      [['oak repair']],
      ['2026-12-30', '2027-01-17'],
    ]);
  });
});

describe('the mail', () => {
  it('leaves out bills that can wait', () => {
    // #given
    const bills = [tax('400.00'), tax('900.00', { waitsUntil: '2027-01-13' })];
    const mailbox = { bills, unfiledReceipts: 2 } as Home['mailbox'];
    // #then
    expect(mailForNow(mailbox)).toEqual({ bills: [bills[0]], unfiledReceipts: 2 });
  });
});

describe('the number on the icon', () => {
  const empty: Home['mailbox'] = {
    drafts: [],
    unfiledReceipts: 0,
    requests: [],
    bills: [],
    invitations: [],
    backupProblem: null,
    waitsUntil: null,
  };
  const rent = () => page('rent');
  const count = (homes: HomeProperty[], mailbox: Partial<Home['mailbox']> = {}) =>
    thingsToDo({ homes, mailbox: { ...empty, ...mailbox } });

  it('counts every question on the home screen once, and not what can wait', () => {
    const later = page('repair', { waitsUntil: '2027-01-10' });
    const homes = [home('a', [rent(), tax('900.00')]), home('b', [tax('700.00'), later])];
    // Both tax bills are one question.
    expect(count(homes)).toBe(2);
  });

  it('counts the mailbox as one, however much is in it', () => {
    expect(count([home('a', [rent()])], { unfiledReceipts: 4, backupProblem: 'Full' })).toBe(2);
  });

  it('leaves out a mailbox that somebody put off', () => {
    expect(count([], { unfiledReceipts: 4, waitsUntil: '2027-01-01' })).toBe(0);
  });
});
