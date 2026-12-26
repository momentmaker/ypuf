import { describe, expect, it } from 'vitest';
import {
  count,
  finishedWords,
  headline,
  invitationLine,
  keepOrder,
  needSummary,
} from '../../src/client/street/words.ts';
import { asDone, dayName, deadline, fileSize, listOf, recordWords } from '../../src/shared/format.ts';
import type {
  BillNeed,
  HomeProperty,
  Need,
  PageNeed,
  ReceiptNeed,
  RequestNeed,
} from '../../src/shared/home.ts';
import { dollars } from '../../src/shared/money.ts';
import { mailLines, needWords } from '../../src/shared/need-words.ts';

const TODAY = '2026-12-23';

const bill = (fields: Partial<BillNeed> = {}): BillNeed => ({
  kind: 'bill',
  id: 'b',
  title: 'Property tax',
  amount: '6214.80',
  estimate: null,
  due: '2027-01-31',
  category: 'taxes',
  isAdded: false,
  ...fields,
});
const receipt: ReceiptNeed = {
  kind: 'receipt',
  id: 'r',
  title: 'Water heater',
  amount: '1890.00',
  due: null,
  spentOn: '2026-12-09',
};
const request: RequestNeed = {
  kind: 'request',
  id: 'q',
  title: 'Delete expense $212.40, Repairs, with 0 files',
  amount: null,
  due: '2026-12-30T18:00:00.000Z',
  agent: 'Claude',
};
const repair: PageNeed = {
  kind: 'repair',
  id: 'w',
  recordId: 'w',
  title: 'Kitchen sink leaks',
  amount: null,
  due: null,
  since: '2026-12-20',
};
const home = (id: string, needs: Need[], kind = 'single_family') => ({ id, needs, kind }) as HomeProperty;
const EMPTY_MAIL = {
  drafts: [],
  unfiledReceipts: 0,
  requests: [],
  bills: [],
  invitations: [],
  backupProblem: null,
};
const drafts = { clusterId: 'c', agent: 'Claude', properties: 2, expenses: 211 };

const serverCode = import.meta.glob<string>('../../src/server/**/*.ts', {
  eager: true,
  query: '?raw',
  import: 'default',
});

describe('money and dates', () => {
  it.each([
    ['6214.80', '$6,214.80'],
    ['1234567.00', '$1,234,567.00'],
    ['0.00', '$0.00'],
    ['-45.10', '−$45.10'],
  ])('writes %s as %s', (amount, words) => {
    expect(dollars(amount)).toBe(words);
  });

  it.each([
    ['2027-01-31', 'by January 31'],
    ['2026-12-24', 'by tomorrow'],
    ['2026-12-23', 'due today'],
    ['2026-12-22', '1 day late'],
    ['2026-11-23', '30 days late'],
    ['2028-01-31', 'by January 31, 2028'],
  ])('says when %s is', (due, words) => {
    expect(deadline(due, TODAY)).toBe(words);
  });

  it('names days without shifting them across time zones', () => {
    expect(dayName('2026-12-09', TODAY)).toBe('Dec 9');
    expect(dayName('2025-01-01', TODAY)).toBe('Jan 1, 2025');
  });

  it('writes sizes and lists the way people do', () => {
    expect([fileSize(900), fileSize(2_400_000), fileSize(1_073_741_824)]).toEqual(['1 KB', '2.3 MB', '1 GB']);
    expect([listOf(['a']), listOf(['a', 'b']), listOf(['a', 'b', 'c'])]).toEqual([
      'a',
      'a and b',
      'a, b, and c',
    ]);
  });
});

describe('what a house needs', () => {
  it('says what a bill is, how much, and by when', () => {
    expect(needWords(bill(), TODAY)).toEqual({
      what: 'Property tax',
      amount: '$6,214.80',
      when: 'by January 31',
    });
  });

  it('says so when a bill has no amount yet', () => {
    expect(needWords(bill({ amount: null }), TODAY).amount).toBe('Amount not in yet');
  });

  it('says about how much a bill will be until the real one comes', () => {
    expect(needWords(bill({ amount: null, estimate: '9700.00' }), TODAY).amount).toBe('About $9,700');
  });

  it('asks for a receipt by what was bought and when', () => {
    expect(needWords(receipt, TODAY)).toEqual({
      what: 'Receipt for “Water heater”',
      amount: '$1,890.00',
      when: 'spent Dec 9',
    });
  });

  it("puts an agent's request in its own words", () => {
    expect(needWords(request, TODAY)).toEqual({
      what: 'Claude asks: delete expense $212.40, Repairs, with 0 files',
      amount: null,
      when: 'answer by December 30',
    });
  });

  it('says how long something without a deadline has waited', () => {
    expect(needWords(repair, TODAY)).toEqual({
      what: 'Kitchen sink leaks',
      amount: null,
      when: 'since Dec 20',
    });
  });

  it('tells a message by more than its subject', () => {
    const message: Need = { ...repair, kind: 'message', title: 'Your rent' };
    expect(needWords(message, TODAY).what).toBe('Message: “Your rent”');
  });

  it('says what a tax protest could save, and by when', () => {
    // #given
    const protest: Need = {
      kind: 'protest',
      id: 'p1 2027',
      recordId: 'p1',
      title: 'Your county value looks high',
      amount: '310.00',
      due: '2027-05-17',
      since: null,
    };
    // #then
    expect(needWords(protest, '2027-05-01')).toEqual({
      what: 'Your county value looks high',
      amount: 'About $310 a year',
      when: 'by May 17',
    });
  });

  it('gives a hearing its day, which is no deadline', () => {
    // #given
    const hearing: Need = {
      kind: 'hearing',
      id: 'p1 hearing',
      recordId: 'p1',
      title: 'Tax protest hearing',
      amount: null,
      due: '2027-06-10',
      since: null,
    };
    // #then
    expect(needWords(hearing, '2027-06-01').when).toBe('Jun 10');
  });

  it('says what finishing did', () => {
    expect([bill(), receipt].map(finishedWords)).toEqual(['Paid', 'Receipt added']);
  });
});

describe('the headline', () => {
  it.each([
    [[home('1', [bill()]), home('2', [receipt])], EMPTY_MAIL, 'Two houses need you'],
    [[home('1', [bill()]), home('2', [])], EMPTY_MAIL, 'One house needs you'],
    [[home('1', [bill()]), home('2', [bill()], 'land')], EMPTY_MAIL, 'Two places need you'],
    [[home('1', [])], { ...EMPTY_MAIL, unfiledReceipts: 2 }, 'You’ve got mail'],
    [[home('1', [])], { ...EMPTY_MAIL, drafts: [drafts] }, 'You’ve got mail'],
    [[home('1', [])], { ...EMPTY_MAIL, backupProblem: 'That key is wrong.' }, 'You’ve got mail'],
    [[home('1', [])], EMPTY_MAIL, 'All unf*ed.'],
  ])('counts what needs the owner', (homes, mailbox, words) => {
    expect(headline(homes, mailbox)).toBe(words);
  });

  it('counts past ten in digits', () => {
    expect([count(3), count(10), count(14)]).toEqual(['three', 'ten', '14']);
  });

  it('sums up the kinds of work under it', () => {
    const homes = [
      home('1', [bill(), bill({ category: 'insurance' })]),
      home('2', [bill(), receipt]),
      home('3', [request, bill({ category: 'utilities' })]),
    ];
    expect(needSummary(homes)).toBe(
      'Two tax bills, an insurance bill, another bill, a missing receipt, and a question from Claude.',
    );
    expect(needSummary([home('1', [bill({ category: 'other' })])])).toBe('A bill.');
    expect(needSummary([home('1', [repair, repair])])).toBe('Two repairs.');
  });
});

describe('the mailbox', () => {
  it('lists what is inside', () => {
    const invitation = { id: 'i', role: 'viewer', clusterName: 'Ana’s rentals', invitedBy: 'Ana' } as const;
    const mailbox = {
      drafts: [drafts],
      unfiledReceipts: 3,
      requests: [request],
      bills: [bill()],
      invitations: [invitation],
      backupProblem: 'That key is wrong.',
    };
    expect(mailLines(mailbox)).toEqual([
      'Your backup needs a look',
      '1 bill to pay',
      '213 records to check',
      '3 receipts to file',
      '1 question from Claude',
      '1 invitation',
    ]);
    expect(mailLines(EMPTY_MAIL)).toEqual([]);
  });
});

describe('records an agent found', () => {
  it('says what is waiting', () => {
    expect(recordWords(drafts)).toBe('2 properties and 211 expenses');
    expect(recordWords({ properties: 1, expenses: 0 })).toBe('1 property');
    expect(recordWords({ properties: 0, expenses: 1 })).toBe('1 expense');
  });
});

describe('being invited', () => {
  const ana = { id: 'i', role: 'viewer', clusterName: 'Ana’s rentals', invitedBy: 'Ana' } as const;

  it('says who wants to share what', () => {
    expect(invitationLine([ana])).toBe('Ana wants to share “Ana’s rentals” with you.');
    expect(invitationLine([{ ...ana, invitedBy: null }])).toBe(
      'Someone wants to share “Ana’s rentals” with you.',
    );
  });

  it('counts them when there are more', () => {
    expect(invitationLine([ana, { ...ana, id: 'j' }])).toBe('You have two invitations to share rentals.');
  });
});

describe('houses stay where they are', () => {
  it('keeps the order from when the owner arrived, and adds new ones at the end', () => {
    expect(keepOrder(['c', 'a', 'b'], ['a', 'b', 'c', 'd'])).toEqual(['c', 'a', 'b', 'd']);
    expect(keepOrder(['c', 'a', 'b'], ['b', 'c'])).toEqual(['c', 'b']);
    expect(keepOrder([], ['b', 'a'])).toEqual(['b', 'a']);
  });
});

describe('the change log', () => {
  it.each([
    ['Add expense $45.10, Home Depot, Supplies', 'Added expense $45.10, Home Depot, Supplies'],
    ['Pay bill Property tax, $6,412.08', 'Paid bill Property tax, $6,412.08'],
    ['Cancel the invitation for ana@example.com', 'Canceled the invitation for ana@example.com'],
    ['Set the owners of 9 Elm St, Austin', 'Set the owners of 9 Elm St, Austin'],
    ['Connect the backup bucket my-rentals', 'Connected the backup bucket my-rentals'],
    ['Post 9 Elm St, Austin on Zillow', 'Posted 9 Elm St, Austin on Zillow'],
    ['Take down 9 Elm St, Austin on Zillow', 'Took down 9 Elm St, Austin on Zillow'],
    ['Turn off emailed receipts', 'Turned off emailed receipts'],
    ['Back up everything to my-rentals', 'Backed up everything to my-rentals'],
    ['Start the 2027 tax protest for 9 Elm St', 'Started the 2027 tax protest for 9 Elm St'],
    ['Match a property to the county by its address', 'Matched a property to the county by its address'],
    ['Go back to the usual tax rate', 'Went back to the usual tax rate'],
  ])('says what happened: %s', (summary, words) => {
    expect(asDone(summary)).toBe(words);
  });

  it('has every verb that a change starts with', () => {
    // #given
    const summaries = Object.values(serverCode).flatMap((code) =>
      [...code.matchAll(/\bsummary:([^\n]+(?:\n\s+[?:][^\n]+)*)/g)].map(([, words = '']) => words),
    );
    // #when
    const verbs = summaries.flatMap((words) =>
      [...words.matchAll(/(?:^|[?:(,] ?)\s*['`]([A-Z][a-z]+) /g)].map(([, verb = '']) => verb),
    );
    // #then
    const forgotten = [...new Set(verbs)].filter((verb) => asDone(verb) === verb).toSorted();
    const sameEitherWay = ['Put', 'Set'];
    expect([verbs.length > 50, forgotten]).toEqual([true, sameEitherWay]);
  });
});
