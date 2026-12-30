import { describe, expect, it } from 'vitest';
import { decisionFor, NO_ANSWER, suggestedAnswer, withoutSettled } from '../../src/client/bank.ts';
import {
  inOrder,
  leaseAt,
  newAddressWords,
  nextPayment,
  rentsOf,
  standingWords,
  statementOf,
  stillThere,
  whenWords,
  whoOwesFirst,
} from '../../src/client/rent.ts';
import { depositLetter, repairLetter, writeLetter } from '../../src/shared/letters.ts';
import type { BankLineRecord, Lease, RentLine } from '../../src/shared/records.ts';

const TODAY = '2026-12-24';
const person = (name: string) => ({ name, email: null, phone: null });
const rent = (on: string, more: Partial<RentLine> = {}): RentLine => ({
  kind: 'rent',
  on,
  amount: '1850.00',
  paid: '0.00',
  note: null,
  days: null,
  ...more,
});

describe('where the tenants stand', () => {
  it.each([
    ['late', { balance: '1850.00', openSince: '2026-12-01', isLate: true }, '$1,850.00 late since Dec 1'],
    ['due', { balance: '1850.00', openSince: '2026-12-23', isLate: false }, '$1,850.00 open since Dec 23'],
    ['paid', { balance: '0.00', openSince: null, isLate: false }, 'Paid. Next rent Jan 1, 2027'],
    ['ahead', { balance: '-150.00', openSince: null, isLate: false }, '$150.00 ahead. Next rent Jan 1, 2027'],
  ])('says it when rent is %s', (_, lease, words) => {
    expect(
      standingWords({ startsOn: '2026-01-01', leftOn: null, ...lease, nextRentOn: '2027-01-01' }, TODAY),
    ).toBe(words);
  });

  it('says when a lease starts that hasn’t yet, or that they leave before', () => {
    const lease = { balance: '0.00', openSince: null, isLate: false, nextRentOn: '2027-02-01' };
    const words = [null, '2027-01-07'].map((leftOn) =>
      standingWords({ ...lease, startsOn: '2027-02-01', leftOn }, TODAY),
    );
    expect(words).toEqual(['Starts Feb 1, 2027', 'Never starts']);
  });
});

describe('the statement', () => {
  it('runs a balance through rent, fees, and payments, newest first', () => {
    // #given
    const entry = { note: null };
    // #when
    const rows = statementOf({
      ledger: [rent('2026-12-01'), rent('2026-11-01')],
      entries: [
        { ...entry, id: 'c', kind: 'late_fee', on: '2026-12-05', amount: '75.00' },
        { ...entry, id: 'b', kind: 'payment', on: '2026-12-01', amount: '1850.00' },
        { ...entry, id: 'a', kind: 'payment', on: '2026-11-01', amount: '1850.00' },
      ],
    });
    // #then
    expect(rows.map(({ what, balance }) => [what, balance])).toEqual([
      ['Late fee', '75.00'],
      ['Payment', '0.00'],
      ['Rent', '1850.00'],
      ['Payment', '0.00'],
      ['Rent', '1850.00'],
    ]);
  });
});

describe('the statement of a month that isn’t whole', () => {
  it('says which days the rent is for', () => {
    const days = { from: '2026-12-15', through: '2026-12-31' };
    const [row] = statementOf({ ledger: [rent('2026-12-15', { amount: '1014.52', days })], entries: [] });
    expect(row?.note).toBe('December 15 to 31');
  });
});

describe('what a payment is likely to be', () => {
  const lease = { rent: '1850.00', firstRent: '1014.52', startsOn: '2026-12-15', ledger: [] };

  it.each([
    [
      'what is left of the oldest rent',
      [rent('2026-12-15', { amount: '1014.52', paid: '14.52' })],
      '1000.00',
    ],
    ['one month when several are open', [rent('2026-12-01'), rent('2026-11-01')], '1850.00'],
    ['the usual rent when nothing is open', [rent('2026-12-01', { paid: '1850.00' })], '1850.00'],
  ])('is %s', (_, ledger, amount) => {
    expect(nextPayment({ ...lease, ledger }, TODAY)).toBe(amount);
  });

  it('is the part of a month before they move in', () => {
    expect(nextPayment(lease, '2026-12-01')).toBe('1014.52');
  });
});

describe('letters', () => {
  const about = {
    lease: {
      tenants: [
        { name: 'Dana Ruiz', email: null, phone: null },
        { name: 'Lee Ruiz', email: null, phone: null },
      ],
      place: 'Creek house',
      balance: '1850.00',
      openSince: '2026-12-01',
      rent: '1850.00',
      endsOn: '2027-02-28',
      deposit: '1850.00',
    },
    sender: 'Sam',
    today: TODAY,
  };

  it('remind with the amount and the day', () => {
    const { body } = writeLetter('reminder', about);
    expect(body).toContain('Hi Dana and Lee,');
    expect(body).toContain('$1,850.00 in rent has been open since December 1.');
  });

  it('offer a new term from the day after the old one ends', () => {
    expect(writeLetter('renewal', about).body).toContain('starting March 1, at $1,850.00 a month');
  });

  it('list each thing kept from a deposit', () => {
    const { body } = depositLetter(about, [
      { what: 'Broken window', amount: '240.00' },
      { what: 'Missing key', amount: '10.00' },
    ]);
    expect(body).toContain('returning $1,600.00 of your $1,850.00 deposit');
    expect(body).toContain('- Broken window: $240.00\n- Missing key: $10.00');
  });
});

describe('the letter about a repair', () => {
  const about = {
    lease: { tenants: [{ name: 'Marcus Bell', email: null, phone: null }], place: '815 Fourth St, Unit A' },
    sender: 'Sam',
    today: TODAY,
  };
  const repair = {
    title: 'Kitchen sink leaks',
    vendor: null,
    scheduledOn: null,
    arrival: null,
    doneOn: null,
  };

  it.each([
    ['nobody is coming yet', {}, 'I’m finding someone'],
    [
      'someone is coming',
      { vendor: 'Ace Plumbing', scheduledOn: '2026-12-29', arrival: 'between 9 and noon' },
      'Ace Plumbing comes on Tuesday, December 29, between 9 and noon.',
    ],
    ['nobody said who comes', { scheduledOn: '2026-12-29' }, 'Someone comes on Tuesday, December 29.'],
    ['it’s done', { doneOn: '2026-12-23' }, 'should be fixed now'],
  ])('says so when %s', (_, change, words) => {
    expect(repairLetter(about, { ...repair, ...change }).body).toContain(words);
  });
});

describe('the lease for a unit', () => {
  const lease = (id: string, unitId: string | null, movedOutOn: string | null = null) => ({
    id,
    unitId,
    leftOn: movedOutOn,
    startsOn: '2026-01-01',
    renewedOn: null as string | null,
  });

  it('is the one whose tenants still live there', () => {
    const leases = [lease('left', 'a', '2026-11-30'), lease('next door', 'b'), lease('here', 'a')];
    expect(leaseAt(leases, 'a', '2026-12-23')?.id).toBe('here');
  });

  it('is the whole place’s lease when nobody rents by the unit', () => {
    expect(leaseAt([lease('all of it', null)], 'a', '2026-12-23')?.id).toBe('all of it');
  });

  it('is the one before a renewal, until that starts', () => {
    const leases = [
      { ...lease('next', null), startsOn: '2027-02-01' },
      { ...lease('now', null), renewedOn: '2027-02-01' },
    ];
    const on = (day: string) => leaseAt(leases, null, day)?.id;
    expect([on('2026-12-23'), on('2027-02-01')]).toEqual(['now', 'next']);
  });

  it('is nobody’s when the repair is about a building with several tenants', () => {
    expect(leaseAt([lease('a', 'a'), lease('b', 'b')], null, '2026-12-23')).toBeUndefined();
  });
});

describe('answers about bank lines', () => {
  const line = (suggestion: BankLineRecord['suggestion']): BankLineRecord => ({
    id: 'line',
    postedOn: TODAY,
    description: 'ACE PLUMBING',
    amount: '-180.00',
    status: 'open',
    suggestion,
    record: null,
    rentEntryId: null,
    expenseId: null,
  });

  it.each([
    ['rent', { as: 'rent', leaseId: 'l' }, { leaseId: 'l' }],
    ['a bill', { as: 'bill', billId: 'b' }, { billId: 'b' }],
    ['an expense in the books', { as: 'booked', expenseId: 'e' }, { expenseId: 'e' }],
    [
      'a new expense',
      { as: 'expense', propertyId: null, category: 'repairs', name: 'Plumber', vendor: 'Ace' },
      { propertyId: null, category: 'repairs', name: 'Plumber', vendor: 'Ace' },
    ],
  ] as const)('send back what ypuf suggested: %s', (_, suggestion, rest) => {
    const answer = suggestedAnswer(line({ ...suggestion, isSure: true }));
    expect(answer && decisionFor('line', answer)).toEqual({ lineId: 'line', as: suggestion.as, ...rest });
  });

  it('wait for the property and the kind of an expense', () => {
    expect(decisionFor('line', { ...NO_ANSWER, what: 'expense', category: 'repairs' })).toBeNull();
  });
});

describe('where the deposit goes', () => {
  const lease = { forwardingAddress: null, tenants: ['Dana Ruiz', 'Lee Park'].map(person), newAddresses: [] };
  const dana = { name: 'Dana Ruiz', address: '9 New St' };

  it.each([
    ['nobody said', {}, []],
    ['the owner typed it', { forwardingAddress: '1 Elm St', newAddresses: [dana] }, ['1 Elm St']],
    ['one of two said', { newAddresses: [dana] }, ['Dana Ruiz: 9 New St']],
    ['both go to the same place', { newAddresses: [dana, { ...dana, name: 'Lee Park' }] }, ['9 New St']],
    [
      'each goes somewhere else',
      { newAddresses: [dana, { name: 'Lee Park', address: '4 Oak Ln' }] },
      ['Dana Ruiz: 9 New St', 'Lee Park: 4 Oak Ln'],
    ],
    ['there is only one tenant', { tenants: [person('Dana Ruiz')], newAddresses: [dana] }, ['9 New St']],
  ])('says it when %s', (_, more, words) => {
    expect(newAddressWords({ ...lease, ...more })).toEqual(words);
  });
});

describe('bank lines that are saved', () => {
  it('leave the answers alone that still miss something', () => {
    // #given
    const started = { ...NO_ANSWER, what: 'expense', name: 'Paint' };
    const answers = { one: { ...NO_ANSWER, what: 'ignore' }, two: started };

    // #when
    const left = withoutSettled(answers, [{ lineId: 'one' }]);

    // #then
    expect(left).toEqual({ two: started });
  });
});

describe('who still lives in a home that gets a new lease', () => {
  const lease = {
    propertyId: 'willow',
    unitId: 'a' as string | null,
    startsOn: '2026-02-01',
    endsOn: '2027-01-31' as string | null,
    leftOn: null as string | null,
    renewedOn: null as string | null,
  };
  const home = { propertyId: 'willow', unitId: 'a' };

  it.each([
    ['their lease hasn’t ended by then', lease, '2027-01-15'],
    ['theirs goes from month to month', { ...lease, endsOn: null }, '2027-06-01'],
    ['they leave after it starts', { ...lease, leftOn: '2027-01-20' }, '2027-01-15'],
    ['theirs is for the whole place', { ...lease, unitId: null }, '2027-01-15'],
    ['they renewed it, for later', { ...lease, renewedOn: '2027-02-01' }, '2027-01-15'],
    ['theirs ended, but nobody noted that they left', { ...lease, endsOn: '2026-11-30' }, '2027-01-15'],
  ])('is them when %s', (_, theirs, startsOn) => {
    expect(stillThere([theirs], home, startsOn, TODAY)).toBe(theirs);
  });

  it.each([
    ['their lease ends before', lease, '2027-02-01'],
    ['they left', { ...lease, leftOn: '2026-12-02' }, '2027-01-15'],
    ['another lease took over from theirs', { ...lease, renewedOn: '2027-01-01' }, '2027-01-15'],
    ['they live in another unit', { ...lease, unitId: 'b' }, '2027-01-15'],
    ['they live in another rental', { ...lease, propertyId: 'pecan' }, '2027-01-15'],
    ['theirs starts after this one', { ...lease, startsOn: '2027-03-01' }, '2027-01-15'],
    ['nobody said yet when it starts', lease, ''],
  ])('is nobody when %s', (_, theirs, startsOn) => {
    expect(stillThere([theirs], home, startsOn, TODAY)).toBeUndefined();
  });
});

describe('beside what somebody owes', () => {
  const TODAY = '2026-12-24';
  const standing = {
    balance: '0.00',
    openSince: null,
    isLate: false,
    nextRentOn: '2027-01-01',
    startsOn: '2025-01-01',
    leftOn: null,
  };

  it.each([
    ['is how late it is', { balance: '1450.00', openSince: '2026-12-15', isLate: true }, '9 days late'],
    [
      'is since when, before it’s late',
      { balance: '9.00', openSince: '2026-12-23' },
      'Due since December 23',
    ],
    ['is the next rent, once it’s paid', {}, 'Next rent January 1'],
    ['is what they are ahead', { balance: '-150.00' }, '$150.00 ahead'],
    ['is when it starts', { startsOn: '2027-01-15', nextRentOn: '2027-01-15' }, 'Starts January 15'],
    ['is nothing more once they left', { nextRentOn: null, leftOn: '2026-12-01' }, 'Paid'],
  ])('%s', (_, more, words) => {
    expect(whenWords({ ...standing, ...more }, TODAY)).toBe(words);
  });
});

describe('how the last rents came in', () => {
  const month = (on: string) => ({ on, state: 'on_time' as const });
  const lease = (id: string, renewsId: string | null, days: string[]) =>
    ({ id, renewsId, lastRents: days.map(month) }) as unknown as Lease;

  it('goes back over a renewal', () => {
    const [before, now] = [
      lease('l1', null, ['2026-10-01', '2026-11-01']),
      lease('l2', 'l1', ['2026-12-01']),
    ];
    expect(rentsOf(now, [before, now]).map(({ on }) => on)).toEqual([
      '2026-10-01',
      '2026-11-01',
      '2026-12-01',
    ]);
    expect(rentsOf(before, [before, now])).toHaveLength(2);
  });

  it('stops after a year', () => {
    const many = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}-01`);
    const [before, now] = [lease('l1', null, many), lease('l2', 'l1', ['2026-01-01'])];
    const dues = rentsOf(now, [before, now]).map(({ on }) => on);
    expect([dues.length, dues[0]]).toEqual([12, '2025-02-01']);
  });
});

describe('the order of the doors', () => {
  const door = (id: string, balance: string, isLate = false) => ({ id, balance, isLate }) as Lease;

  it('starts with whoever is late, and then with whoever still has time', () => {
    const doors = [door('paid', '0.00'), door('open', '5.00'), door('late', '5.00', true)];
    expect(whoOwesFirst(doors).map(({ id }) => id)).toEqual(['late', 'open', 'paid']);
  });

  it('stays the same while the page is open, with new ones at the end', () => {
    const doors = [door('new', '5.00', true), door('paid', '0.00'), door('late', '0.00')];
    expect(inOrder(doors, ['late', 'open', 'paid']).map(({ id }) => id)).toEqual(['late', 'paid', 'new']);
  });
});
