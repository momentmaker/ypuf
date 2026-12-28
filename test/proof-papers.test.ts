import { describe, expect, it } from 'vitest';
import type { Notice } from '../src/shared/notices.ts';
import type { Paper } from '../src/shared/papers/paper.ts';
import {
  coverPaper,
  depositPaper,
  exhibitsFor,
  messagesPaper,
  noticePaper,
  rentPaper,
  repairsPaper,
  roomsPaper,
} from '../src/shared/papers/proof.ts';
import { PROOF_PARTS, type Proof, type ProofPart } from '../src/shared/proof.ts';
import type { Message } from '../src/shared/records.ts';
import { rentHistory } from '../src/shared/rent-history.ts';
import { writeIn } from '../src/shared/translate.ts';
import { zh } from '../src/shared/zh.ts';

const TODAY = '2026-12-23';
const TERMS = {
  rentCents: 185_000,
  dueDay: 1,
  countFrom: '2026-09-01',
  graceDays: 2,
  lastDay: null,
  parts: [],
};
const paid = (on: string, cents = 185_000) => ({ kind: 'payment' as const, on, cents, note: null });
const NOTICE: Notice = {
  id: 'n1',
  leaseId: 'l1',
  kind: 'pay_or_vacate',
  title: 'Notice to pay rent or vacate',
  paper: {
    title: 'Notice to pay rent or vacate',
    blocks: [
      { kind: 'text', text: 'Pay the $1,850. Then you can stay.' },
      { kind: 'heading', text: 'How it was delivered' },
      { kind: 'boxes', items: [{ text: 'By hand', isTicked: false }] },
    ],
  },
  leaveBy: '2026-12-18',
  givenOn: '2026-12-15',
  givenAt: '16:05',
  how: 'inside',
  details: 'On the kitchen table',
  givenBy: 'Sam Fox',
  files: [{ id: 'p1', name: 'Table.jpg', contentType: 'image/jpeg' }],
  isOver: false,
};
const MESSAGE = {
  subject: 'Rent for December',
  body: 'Hi Dana,\n\nThe rent is late.',
  sentAt: '2026-12-05T15:30:00.000Z',
  sentBy: 'email',
  isText: false,
  to: ['dana@example.com'],
  phones: [],
} as unknown as Message;

const proof = (fields: Partial<Proof> = {}): Proof => ({
  leaseId: 'l1',
  clusterId: 'c1',
  propertyId: 'p1',
  state: 'TX',
  place: 'Oakline',
  address: '2210 Oakline Ave, Austin, TX 78704',
  landlords: ['Sam Fox'],
  hasOwners: true,
  tenants: [
    { name: 'Dana Ruiz', email: null, phone: null },
    { name: 'Lee Park', email: null, phone: null },
  ],
  leases: [{ id: 'l1', startsOn: '2026-09-01', endsOn: '2027-08-31', rent: '1850.00' }],
  movedOutOn: null,
  today: TODAY,
  history: rentHistory(
    [{ terms: TERMS, entries: [paid('2026-09-01'), paid('2026-10-11'), paid('2026-11-01')] }],
    TODAY,
  ),
  charges: [],
  notices: [NOTICE],
  messages: [MESSAGE],
  rooms: [],
  deposit: { amount: '1850.00', settledOn: null, deductions: [], hasNewAddress: false },
  repairs: [],
  files: [],
  ...fields,
});

/** Every fact and row of a paper as one line each. */
const linesOf = ({ blocks }: Paper): string[] =>
  blocks.flatMap((block) => {
    if (block.kind === 'facts') return block.rows.map((row) => row.join(': '));
    if (block.kind === 'table') return block.rows.map((row) => row.join(' | '));
    if (block.kind === 'sides') {
      return block.sides.map((side) =>
        [side.title, side.text, ...side.photos.map(({ id }) => id)].join(' | '),
      );
    }
    return 'text' in block ? [block.text] : [block.kind];
  });
const file = (id: string, name: string, contentType = 'application/pdf') =>
  ({
    id,
    name,
    kind: 'document',
    contentType,
    sizeBytes: 1,
    createdAt: '2026-09-01',
    signed: null,
  }) as Proof['files'][number];

describe('the first page', () => {
  const cover = (about: 'rent' | 'leaving' | 'deposit', fields: Partial<Proof> = {}) =>
    linesOf(coverPaper(proof(fields), about, [{ letter: 'A', title: 'Residential lease', page: 2 }], false));

  it('says who, where, and since when', () => {
    expect(cover('rent').slice(0, 6)).toEqual([
      'The home: 2210 Oakline Ave, Austin, TX 78704',
      'Landlord: Sam Fox',
      'Tenants: Dana Ruiz and Lee Park',
      'First day of the lease: September 1, 2026',
      'It ends on: August 31, 2027',
      'Rent a month: $1,850.00',
    ]);
  });

  it('answers what the court form asks about late rent', () => {
    expect(cover('rent')).toEqual(
      expect.arrayContaining([
        'Rent due and unpaid on December 23, 2026: $1,850.00',
        'Unpaid since: December 1, 2026',
        'Rent that was late before the month of the notice: Rent of October 1, 2026: 10 days late',
        'They got it on: December 15, 2026, 4:05 PM',
        'How: Left inside the home, in plain sight. On the kitchen table',
        'It gave them until: December 18, 2026',
      ]),
    );
  });

  it('leaves the rent out when the case is about something else', () => {
    expect(cover('leaving').join('\n')).not.toContain('unpaid');
  });

  it('says what happened to the deposit, and how fast', () => {
    const deposit = {
      amount: '1850.00',
      settledOn: '2026-12-20',
      deductions: [{ what: 'A broken door', amount: '300.00' }],
      hasNewAddress: false,
    };
    expect(cover('deposit', { deposit, movedOutOn: '2026-11-30' })).toEqual(
      expect.arrayContaining([
        'Deposit: $1,850.00',
        'Kept: $300.00',
        'Returned: $1,550.00',
        'Settled on: December 20, 2026, 20 days after they moved out',
      ]),
    );
  });

  it('has the rent and the last day of now, and not of a renewal that starts later', () => {
    const leases = [
      { id: 'l0', startsOn: '2026-01-01', endsOn: '2026-12-31', rent: '1850.00' },
      { id: 'l1', startsOn: '2027-01-01', endsOn: '2027-12-31', rent: '1950.00' },
    ];
    expect(cover('leaving', { leases })).toEqual(
      expect.arrayContaining(['It ends on: December 31, 2026', 'Rent a month: $1,850.00']),
    );
  });

  it('lists what is behind it, with the page', () => {
    expect(cover('rent')).toContain('A. Residential lease | 2');
  });

  it('stays in English when the owner reads the website in Chinese', () => {
    const papers = (language: typeof zh | null) =>
      writeIn(language, () => [
        coverPaper(proof(), 'rent', [], true),
        ...exhibitsFor(proof(), new Set(PROOF_PARTS), new Set()),
      ]);
    expect(papers(zh)).toEqual(papers(null));
  });
});

describe('the parts', () => {
  it('says which days a part of a month is for', () => {
    // #given
    const part = { from: '2026-12-15', through: '2026-12-31', on: '2026-12-15', cents: 101_452 };
    const history = rentHistory(
      [{ terms: { ...TERMS, countFrom: '2026-12-15', parts: [part] }, entries: [] }],
      TODAY,
    );
    // #when
    const lines = linesOf(rentPaper(proof({ history })));
    // #then
    expect(lines).toContain('December 15, 2026 | Rent. December 15 to 31 | $1,014.52 |  | $1,014.52');
  });

  it('has rent alone, with fees apart from it', () => {
    const charges = [{ on: '2026-12-04', what: 'late_fee' as const, amount: '50.00', note: null }];
    expect(linesOf(rentPaper(proof({ charges })))).toEqual(
      expect.arrayContaining([
        'October 11, 2026 | Payment |  | $1,850.00 | $0.00',
        'December 1, 2026 | Rent | $1,850.00 |  | $1,850.00',
        'Rent due and unpaid on December 23, 2026: $1,850.00',
        'These are not part of the rent above.',
        'December 4, 2026 | Late fee | $50.00',
      ]),
    );
  });

  it('says first how they got the notice, and leaves out the empty boxes on it', () => {
    expect(linesOf(noticePaper(NOTICE))).toEqual([
      'How they got it',
      'When: December 15, 2026, 4:05 PM',
      'How: Left inside the home, in plain sight',
      'Where: On the kitchen table',
      'Given by: Sam Fox',
      'It gave them until: December 18, 2026',
      'What it says',
      'Pay the $1,850. Then you can stay.',
    ]);
  });

  it('says when each message went out, in Texas time, and to whom', () => {
    expect(linesOf(messagesPaper(proof()))).toEqual([
      'Rent for December',
      'Sent: December 5, 2026, 9:30 AM',
      'How: Email to dana@example.com',
      'Hi Dana,',
      'The rent is late.',
    ]);
  });

  it('puts what a room was like before beside what it was like after', () => {
    const rooms = [
      {
        room: 'Kitchen',
        in: { note: null, photos: [{ id: 'a', words: 'Taken September 1, 2026' }] },
        out: { note: 'The door is broken.', photos: [{ id: 'b', words: 'Taken November 30, 2026' }] },
      },
      { room: 'Bath', in: { note: 'All good.', photos: [] }, out: { note: null, photos: [] } },
    ];
    expect(linesOf(roomsPaper(proof({ rooms })))).toEqual([
      'Kitchen',
      'Move-in |  | a',
      'Move-out | The door is broken. | b',
      'Bath',
      'Move-in | All good.',
      'Move-out | Nothing noted',
    ]);
  });

  it('lists what was kept from the deposit, and all of it together', () => {
    const deposit = {
      amount: '1850.00',
      settledOn: '2026-12-20',
      deductions: [
        { what: 'A broken door', amount: '300.00' },
        { what: 'Paint', amount: '120.50' },
      ],
      hasNewAddress: true,
    };
    expect(linesOf(depositPaper(proof({ deposit })))).toEqual(
      expect.arrayContaining([
        'Their new address: The landlord has it',
        'A broken door | $300.00',
        'Paint | $120.50',
        'Together | $420.50',
      ]),
    );
  });

  it('says when each repair was reported and fixed', () => {
    const repairs = [
      {
        title: 'Leaky sink',
        reportedOn: '2026-10-02',
        reportedBy: 'Dana Ruiz',
        doneOn: '2026-10-04',
        vendor: 'Lone Star Plumbing',
      },
      { title: 'Door', reportedOn: '2026-12-01', reportedBy: null, doneOn: null, vendor: null },
    ];
    expect(linesOf(repairsPaper(proof({ repairs })))).toEqual([
      'October 2, 2026 | Leaky sink | Dana Ruiz | October 4, 2026, by Lone Star Plumbing',
      'December 1, 2026 | Door |  | Not yet',
    ]);
  });
});

describe('what goes in', () => {
  const files = [
    file('f1', 'Residential lease.pdf'),
    file('f2', 'Page 1.jpg', 'image/jpeg'),
    file('f3', 'Pet agreement.PDF'),
    file('f4', 'Page 2.jpg', 'image/jpeg'),
  ];
  const all = new Set(files.map(({ id }) => id));
  const titles = (parts: readonly ProofPart[], ids = all) =>
    exhibitsFor(proof({ files }), new Set(parts), ids).map(({ title, sources }) => [title, sources.length]);

  it('is each PDF by its name, and all photos of papers as one', () => {
    expect(titles(['lease'])).toEqual([
      ['Residential lease', 1],
      ['Pet agreement', 1],
      ['Papers, in photos', 2],
    ]);
  });

  it('is in order of date', () => {
    const notices = [NOTICE, { ...NOTICE, id: 'n0', title: 'An earlier one', givenOn: '2026-10-08' }];
    const exhibits = exhibitsFor(proof({ notices }), new Set(['notices']), all);
    expect(exhibits.map(({ title }) => title)).toEqual(['An earlier one', 'Notice to pay rent or vacate']);
  });

  it('is only what the owner picked', () => {
    expect(titles(['notices', 'lease'], new Set(['f1']))).toEqual([
      ['Residential lease', 1],
      ['Notice to pay rent or vacate', 2],
    ]);
  });

  it('leaves out the parts that have nothing in them', () => {
    expect(titles(PROOF_PARTS, new Set())).toEqual([
      ['Rent, line by line', 1],
      ['Notice to pay rent or vacate', 2],
      ['Messages to the tenants', 1],
      ['The deposit', 1],
    ]);
  });
});
