import { describe, expect, it } from 'vitest';
import { decisionFor, NO_ANSWER, suggestedAnswer } from '../../src/client/bank.ts';
import { depositLetter, writeLetter } from '../../src/client/letters.ts';
import { standingWords, statementOf } from '../../src/client/rent.ts';
import type { BankLineRecord } from '../../src/shared/records.ts';

const TODAY = '2026-12-24';

describe('where the tenants stand', () => {
  it.each([
    ['late', { balance: '1850.00', openSince: '2026-12-01', isLate: true }, '$1,850.00 late since Dec 1'],
    ['due', { balance: '1850.00', openSince: '2026-12-23', isLate: false }, '$1,850.00 open since Dec 23'],
    ['paid', { balance: '0.00', openSince: null, isLate: false }, 'Paid. Next rent Jan 1, 2027'],
    ['ahead', { balance: '-150.00', openSince: null, isLate: false }, '$150.00 ahead. Next rent Jan 1, 2027'],
  ])('says it when rent is %s', (_, lease, words) => {
    expect(standingWords({ ...lease, nextRentOn: '2027-01-01' }, TODAY)).toBe(words);
  });
});

describe('the statement', () => {
  it('runs a balance through rent, fees, and payments, newest first', () => {
    // #given
    const rent = (on: string) => ({ kind: 'rent' as const, on, amount: '1850.00', paid: '0.00', note: null });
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
      { as: 'expense', propertyId: null, category: 'repairs', vendor: 'Ace' },
      { propertyId: null, category: 'repairs', vendor: 'Ace' },
    ],
  ] as const)('send back what ypuf suggested: %s', (_, suggestion, rest) => {
    const answer = suggestedAnswer(line({ ...suggestion, isSure: true }));
    expect(answer && decisionFor('line', answer)).toEqual({ lineId: 'line', as: suggestion.as, ...rest });
  });

  it('wait for the property and the kind of an expense', () => {
    expect(decisionFor('line', { ...NO_ANSWER, what: 'expense', category: 'repairs' })).toBeNull();
  });
});
