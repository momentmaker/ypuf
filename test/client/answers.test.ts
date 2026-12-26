import { describe, expect, it } from 'vitest';
import {
  adsAnswer,
  bankAnswer,
  billsAnswer,
  countOfFiles,
  houseAnswer,
  leaseSentence,
  makesAnswer,
  messagesAnswer,
  moneyAnswer,
  moneySentence,
  outToSignAnswer,
  papersAnswer,
  type Renters,
  rentAnswer,
  rentalSentence,
  rentalsSentence,
  repairsAnswer,
  roomsAnswer,
  spentAnswer,
  taxesAnswer,
  tenantsAnswer,
} from '../../src/client/answers.ts';
import type { Earnings, PropertyEarnings } from '../../src/shared/earnings.ts';
import type { Equipment } from '../../src/shared/equipment.ts';
import type {
  Bill,
  FileRecord,
  Lease,
  LeaseDetail,
  ListingDetail,
  Message,
  YearSummary,
} from '../../src/shared/records.ts';
import type { Repair } from '../../src/shared/repairs.ts';
import type { Signing } from '../../src/shared/signing.ts';
import type { TaxOverview } from '../../src/shared/taxes.ts';

const TODAY = '2026-12-26';
let last = 0;
const lease = (names: string[], more: Partial<Lease> = {}): Lease =>
  ({
    leftOn: more.movedOutOn ?? null,
    id: `l${++last}`,
    tenants: names.map((name) => ({ name, email: null, phone: null })),
    unitId: null,
    unit: null,
    startsOn: '2026-01-01',
    movedOutOn: null,
    isLate: false,
    balance: '0.00',
    openSince: null,
    nextRentOn: '2027-01-01',
    renewsId: null,
    renewedById: null,
    renewedOn: null,
    ...more,
  }) as Lease;
const RENEWAL = { renewsId: 'old' };
const TAKEN_OVER = { renewedById: 'new', renewedOn: '2026-12-01' };
const TO_RENEW = { renewedById: 'new', renewedOn: '2027-02-01' };
const LATE = { isLate: true, balance: '745.00', openSince: '2026-12-14' };
const inUnit = (unit: string, name: string, more: Partial<Lease> = {}) =>
  lease([name], { unitId: unit, unit, ...more });
const units = (...names: string[]) => names.map((name) => ({ id: name, name }));
const FOURTH: Renters = {
  units: units('A', 'B', 'C', 'D'),
  leases: [
    inUnit('A', 'Marcus Bell', LATE),
    inUnit('B', 'Priya Shah', LATE),
    inUnit('C', 'Tom Reed', { movedOutOn: '2026-12-14' }),
    inUnit('D', 'Elena Cruz'),
  ],
};

describe('the sentence at the top of a rental', () => {
  it.each<[string, Renters]>([
    [
      'Dana and Lee live here, and the rent is in.',
      { units: [], leases: [lease(['Dana Ruiz', 'Lee Ruiz'])] },
    ],
    ['Grace lives here, and the rent is in.', { units: [], leases: [lease(['Grace Lindgren'])] }],
    ['Dana is late with the rent.', { units: [], leases: [lease(['Dana Ruiz'], LATE)] }],
    [
      'Grace lives here. The rent isn’t in yet.',
      { units: [], leases: [lease(['Grace Lindgren'], { balance: '10.00', openSince: '2026-12-25' })] },
    ],
    ['Marcus and Priya are late with the rent, and 1 unit is empty.', FOURTH],
    [
      'All 2 units are rented, and the rent is in.',
      { units: units('A', 'B'), leases: [inUnit('A', 'Marcus Bell'), inUnit('B', 'Priya Shah')] },
    ],
    [
      '1 unit is empty. Everybody else’s rent is in.',
      { units: units('A', 'B'), leases: [inUnit('A', 'Marcus Bell')] },
    ],
    ['Nobody lives here right now.', { units: [], leases: [] }],
    [
      'Nobody lives here right now.',
      { units: units('A', 'B'), leases: [inUnit('A', 'Tom Reed', { movedOutOn: '2026-12-01' })] },
    ],
    [
      'Nobody lives here yet. Dana moves in on January 15.',
      { units: [], leases: [lease(['Dana Ruiz'], { startsOn: '2027-01-15' })] },
    ],
    // Renewed early, so both leases are in the list.
    [
      'Dana lives here, and the rent is in.',
      {
        units: [],
        leases: [
          lease(['Dana Ruiz'], { ...RENEWAL, startsOn: '2027-02-01' }),
          lease(['Dana Ruiz'], TO_RENEW),
        ],
      },
    ],
    // Something is still open on the ones before.
    [
      'Dana is late with the rent.',
      {
        units: [],
        leases: [
          lease(['Dana Ruiz'], RENEWAL),
          lease(['Dana Ruiz'], { ...RENEWAL, ...TAKEN_OVER, balance: '5.00' }),
          lease(['Dana Ruiz'], { ...TAKEN_OVER, ...LATE }),
        ],
      },
    ],
    [
      'Dana lives here. The rent isn’t in yet.',
      {
        units: [],
        leases: [
          lease(['Dana Ruiz'], RENEWAL),
          lease(['Dana Ruiz'], { ...TAKEN_OVER, balance: '20.00', openSince: '2026-12-25' }),
        ],
      },
    ],
    // They left on the renewal, before it started.
    [
      'Nobody lives here right now.',
      {
        units: [],
        leases: [
          lease(['Dana Ruiz'], { ...TO_RENEW, leftOn: '2026-12-10' }),
          lease(['Dana Ruiz'], { ...RENEWAL, startsOn: '2027-02-01', movedOutOn: '2026-12-10' }),
        ],
      },
    ],
    // What people before them still owe is none of theirs.
    [
      'Marcus lives here, and the rent is in.',
      {
        units: [],
        leases: [
          lease(['Marcus Bell']),
          lease(['Dana Ruiz'], { ...TAKEN_OVER, ...LATE, leftOn: '2026-12-10' }),
        ],
      },
    ],
    // A charge on the lease that hasn't started.
    [
      'Dana is late with the rent.',
      {
        units: [],
        leases: [
          lease(['Dana Ruiz'], TO_RENEW),
          lease(['Dana Ruiz'], { ...RENEWAL, startsOn: '2027-02-01', ...LATE }),
        ],
      },
    ],
    // Renewed before the first lease even starts.
    [
      'Nobody lives here yet. Dana moves in on January 15.',
      {
        units: [],
        leases: [
          lease(['Dana Ruiz'], { ...RENEWAL, startsOn: '2028-01-15' }),
          lease(['Dana Ruiz'], { startsOn: '2027-01-15', renewedById: 'new', renewedOn: '2028-01-15' }),
        ],
      },
    ],
    // They gave notice, and still live there.
    [
      'Tom is late with the rent.',
      { units: [], leases: [lease(['Tom Reed'], { movedOutOn: '2027-01-31', ...LATE })] },
    ],
    [
      'All 2 units are rented, and the rent is in.',
      {
        units: units('A', 'B'),
        leases: [
          inUnit('A', 'Tom Reed', { movedOutOn: '2027-01-31' }),
          inUnit('B', 'Dana Ruiz', TO_RENEW),
          inUnit('B', 'Dana Ruiz', { ...RENEWAL, startsOn: '2027-02-01' }),
        ],
      },
    ],
  ])('%s', (words, renters) => {
    expect(rentalSentence(renters, TODAY)).toBe(words);
  });
});

describe('the sentence at the top of all rentals', () => {
  const OAK: Renters = { units: [], leases: [lease(['Dana Ruiz', 'Lee Ruiz'])] };
  const EMPTY: Renters = { units: [], leases: [] };
  it.each<[string, Renters[]]>([
    ['Dana and Lee live here, and the rent is in.', [OAK]],
    [
      'All 2 homes are rented, and the rent is in.',
      [OAK, { units: [], leases: [lease(['Grace Lindgren'])] }],
    ],
    [
      'All 2 homes are rented.',
      [OAK, { units: [], leases: [lease(['Grace Lindgren'], { balance: '5.00', openSince: TODAY })] }],
    ],
    ['Marcus and Priya are late with the rent, and 1 of 5 homes is empty.', [FOURTH, OAK]],
    ['1 of 2 homes is empty. Everybody else’s rent is in.', [OAK, EMPTY]],
    ['2 of 3 homes are empty. Everybody else’s rent is in.', [OAK, EMPTY, EMPTY]],
    ['Nobody lives in any of your 2 homes right now.', [EMPTY, EMPTY]],
    [
      '4 tenants are late with the rent.',
      ['Ana', 'Ben', 'Cy', 'Di'].map((name) => ({ units: [], leases: [lease([name], LATE)] })),
    ],
  ])('%s', (words, rentals) => {
    expect(rentalsSentence(rentals, TODAY)).toBe(words);
  });
});

describe('the sentence at the top of the money', () => {
  const month = (due: string, paid: string, name: string, more: Partial<Lease> = {}) =>
    lease([name], { thisMonth: { due, paid }, ...more });
  it.each<[string, Lease[]]>([
    [
      '$2,350 of $3,800 is in for December. Marcus is late.',
      [month('2350.00', '2350.00', 'Dana Ruiz'), month('1450.00', '0.00', 'Marcus Bell', LATE)],
    ],
    ['All the rent for December is in, $2,350.', [month('2350.00', '2350.00', 'Dana Ruiz')]],
    ['$0 of $1,450 is in for December.', [month('1450.00', '0.00', 'Marcus Bell')]],
    ['No rent is due in December.', []],
  ])('%s', (words, leases) => {
    expect(moneySentence(leases, TODAY)).toBe(words);
  });

  const onTheFifth = { nextRentOn: '2027-01-05' };
  it.each<[string, Lease[]]>([
    ['No rent has come due in January yet.', [month('0.00', '0.00', 'Dana Ruiz', onTheFifth)]],
    [
      'All the rent due so far in January is in, $1,000.',
      [month('1000.00', '1000.00', 'Grace Lindgren'), month('0.00', '0.00', 'Dana Ruiz', onTheFifth)],
    ],
    [
      'All the rent for January is in, $1,000.',
      [month('1000.00', '1000.00', 'Grace Lindgren', { nextRentOn: '2027-02-01' })],
    ],
  ])('with more to come, or not: %s', (words, leases) => {
    expect(moneySentence(leases, '2027-01-02')).toBe(words);
  });

  it.each([
    ['one name', 'Maria Garcia', 'Maria Garcia'],
    ['one first name', 'Maria Garcia', 'Maria Lopez'],
  ])('counts two people with %s at two rentals', (_, ...names) => {
    const marias = names.map((name, i) => month('745.00', '0.00', name, { ...LATE, propertyId: `p${i}` }));
    expect(moneySentence(marias, TODAY)).toMatch(/ 2 tenants are late\.$/);
  });

  it.each<[string, Lease[]]>([
    ['$745 still to come', [lease(['Dana Ruiz']), lease(['Marcus Bell'], LATE)]],
    ['Everybody has paid', [lease(['Dana Ruiz'])]],
    ['$10 still to come', [lease(['Dana Ruiz'], { balance: '10.00', openSince: TODAY })]],
    ['Nobody lives in your rentals right now', []],
    ['Nobody lives in your rentals right now', [lease(['Dana Ruiz'], { startsOn: '2027-01-15' })]],
    [
      '$1,450 still to come',
      [lease(['Dana Ruiz']), lease(['Marcus Bell'], { balance: '1450.00', movedOutOn: '2026-12-20' })],
    ],
  ])('about rent: %s', (words, leases) => {
    expect(rentAnswer(leases, TODAY)).toBe(words);
  });
});

describe('the sentence at the top of a lease', () => {
  it.each<[string, Lease]>([
    ['Dana and Lee are paid up. The next rent comes on January 1.', lease(['Dana Ruiz', 'Lee Ruiz'])],
    ['Grace is paid up. The next rent comes on January 1.', lease(['Grace Lindgren'])],
    ['Dana owes $745.00, late since Dec 14.', lease(['Dana Ruiz'], LATE)],
    [
      'Dana and Lee owe $10.00, open since Dec 25.',
      lease(['Dana Ruiz', 'Lee Ruiz'], { balance: '10.00', openSince: '2026-12-25' }),
    ],
    [
      'Tom moved out on December 14. The $1,450.00 deposit isn’t settled yet.',
      lease(['Tom Reed'], { movedOutOn: '2026-12-14', deposit: '1450.00', depositSettledOn: null }),
    ],
    [
      'Tom moved out on December 1.',
      lease(['Tom Reed'], { movedOutOn: '2026-12-01', deposit: '1450.00', depositSettledOn: '2026-12-20' }),
    ],
    ['Tom moves out on December 31.', lease(['Tom Reed'], { movedOutOn: '2026-12-31', deposit: '0.00' })],
    ['Dana and Lee move in on January 15.', lease(['Dana Ruiz', 'Lee Ruiz'], { startsOn: '2027-01-15' })],
    ['Dana is paid up. The next rent comes on January 1.', lease(['Dana Ruiz'], TO_RENEW)],
    [
      'Dana is paid up. The new lease starts on February 1.',
      lease(['Dana Ruiz'], { ...TO_RENEW, nextRentOn: null }),
    ],
    ['A new lease follows this one.', lease(['Dana Ruiz'], TAKEN_OVER)],
    [
      'A new lease follows this one. Dana still owes $745.00.',
      lease(['Dana Ruiz'], { ...TAKEN_OVER, ...LATE }),
    ],
    [
      'Tom moved out on December 14. Tom still owes $745.00.',
      lease(['Tom Reed'], { ...LATE, movedOutOn: '2026-12-14', deposit: '0.00' }),
    ],
    [
      'The new lease with Dana starts on February 1.',
      lease(['Dana Ruiz'], { ...RENEWAL, startsOn: '2027-02-01' }),
    ],
  ])('%s', (words, one) => {
    expect(leaseSentence(one, TODAY)).toBe(words);
  });
});

describe('what a closed part of the page says', () => {
  it.each<[string, Renters]>([
    ['Paid. Next rent Jan 1, 2027', { units: [], leases: [lease(['Dana Ruiz'])] }],
    ['$745.00 late since Dec 14', { units: [], leases: [lease(['Dana Ruiz'], LATE)] }],
    ['3 of 4 units rented. Marcus and Priya are late', FOURTH],
    ['No lease yet', { units: [], leases: [] }],
    // The old one is only there because of its locks.
    [
      '$745.00 late since Dec 14',
      {
        units: [],
        leases: [lease(['Dana Ruiz'], { ...RENEWAL, ...LATE }), lease(['Dana Ruiz'], TAKEN_OVER)],
      },
    ],
    [
      '$765.00 late since Dec 10',
      {
        units: [],
        leases: [
          lease(['Dana Ruiz'], { ...RENEWAL, ...LATE }),
          lease(['Dana Ruiz'], { ...TAKEN_OVER, balance: '20.00', openSince: '2026-12-10' }),
        ],
      },
    ],
    [
      '$745.00 late since Dec 14',
      {
        units: [],
        leases: [lease(['Dana Ruiz'], RENEWAL), lease(['Dana Ruiz'], { ...TAKEN_OVER, ...LATE })],
      },
    ],
    [
      'Dana moves in on January 15',
      { units: [], leases: [lease(['Dana Ruiz'], { startsOn: '2027-01-15' })] },
    ],
  ])('about tenants: %s', (words, renters) => {
    expect(tenantsAnswer(renters, TODAY)).toBe(words);
  });

  const earned = (rent: string, left: string) => ({ rent, left }) as PropertyEarnings;
  it.each<[string, PropertyEarnings | undefined, string]>([
    ['Made $1,826 in 2026, after everything', earned('28200.00', '1826.40'), '34223.97'],
    ['$412 short in 2026, after everything', earned('9000.00', '-411.60'), '9411.60'],
    ['Spent $640 in 2026', earned('0.00', '-640.00'), '640.00'],
    ['Nothing in 2026 yet', undefined, '0.00'],
  ])('about money: %s', (words, one, spent) => {
    expect(moneyAnswer(one, spent, 2026)).toBe(words);
  });

  const bill = (title: string, dueOn: string, more: Partial<Bill> = {}) =>
    ({ title, dueOn, expenseId: null, paysItself: false, ...more }) as Bill;
  it.each<[string, Bill[]]>([
    ['HOA dues, 2 days late', [bill('Insurance', '2027-01-14'), bill('HOA dues', '2026-12-24')]],
    [
      'Next is Insurance, by January 14',
      [bill('Mortgage', '2027-01-05', { paysItself: true }), bill('Insurance', '2027-01-14')],
    ],
    ['Mortgage pays itself on Jan 5, 2027', [bill('Mortgage', '2027-01-05', { paysItself: true })]],
    ['Nothing to pay', [bill('Insurance', '2026-01-14', { expenseId: 'e' })]],
  ])('about bills: %s', (words, bills) => {
    expect(billsAnswer(bills, TODAY)).toBe(words);
  });

  const repair = (title: string, status: Repair['status']) => ({ title, status }) as Repair;
  const thing = (more: Partial<Equipment>): Equipment =>
    ({
      kind: 'air_conditioner',
      name: null,
      madeOn: null,
      installedOn: null,
      warrantyUntil: null,
      isWarrantySeen: false,
      ...more,
    }) as Equipment;
  it.each<[string, Repair[], Equipment[]]>([
    ['Kitchen sink leaks', [repair('Kitchen sink leaks', 'new'), repair('Loose knob', 'done')], []],
    ['2 open repairs', [repair('Sink', 'new'), repair('Fan', 'scheduled')], []],
    ['Nothing to fix', [repair('Loose knob', 'done')], [thing({})]],
  ])('about the house: %s', (words, repairs, things) => {
    expect(houseAnswer(repairs, things, TODAY)).toBe(words);
  });

  const signing = (status: Signing['status'], more: Partial<Signing> = {}) =>
    ({
      status,
      title: 'Pet agreement',
      createdAt: '2026-12-20T00:00:00Z',
      expiresAt: '2027-01-10T00:00:00Z',
      signers: [
        { id: 't', role: 'Tenant', name: 'Grace', email: 'g@example.com', signedAt: null, declinedAt: null },
      ],
      ...more,
    }) as Signing;
  const refused = signing('declined', {
    signers: [{ role: 'Tenant', name: 'Tom', declinedAt: '2026-12-21T00:00:00Z' }] as Signing['signers'],
  });
  it.each<[string, FileRecord[], Signing[]]>([
    ['Pet agreement: Waiting for Grace', [], [signing('done'), signing('out')]],
    [
      'Pet agreement: It ran out before everyone signed',
      [],
      [signing('out', { expiresAt: '2026-12-22T00:00:00Z' })],
    ],
    [
      '1 signed',
      [],
      [
        signing('out', { createdAt: '2026-12-01T00:00:00Z', expiresAt: '2026-12-15T00:00:00Z' }),
        signing('done', { createdAt: '2026-12-20T00:00:00Z' }),
      ],
    ],
    ['2 out to sign', [], [signing('out'), signing('out')]],
    [
      'Lease renewal: Your turn to sign',
      [],
      [
        signing('out'),
        signing('out', {
          title: 'Lease renewal',
          createdAt: '2026-12-10T00:00:00Z',
          signers: [
            { role: 'Tenant', name: 'Grace', email: 'g@example.com', signedAt: '2026-12-11T00:00:00Z' },
            { role: 'Landlord', name: 'Sam', email: null, signedAt: null },
          ] as Signing['signers'],
        }),
      ],
    ],
    ['Pet agreement: Tom said no', [], [refused]],
    ['1 signed', [], [refused, signing('done', { createdAt: '2026-12-24T00:00:00Z' })]],
    ['1 signed, 1 paper', [{ kind: 'document' } as FileRecord], [signing('done'), signing('taken_back')]],
    ['None yet', [], []],
  ])('about papers: %s', (words, files, signings) => {
    expect(papersAnswer(files, signings, new Date(`${TODAY}T18:00:00Z`))).toBe(words);
  });

  const message = (sentAt: string | null) => ({ sentAt }) as Message;
  it.each<[string, Message[]]>([
    ['1 ready to send', [message(null), message('2026-12-20T18:00:00Z')]],
    ['Last one on Dec 20', [message('2026-12-20T18:00:00Z'), message('2026-11-20T18:00:00Z')]],
    ['None yet', []],
  ])('about messages: %s', (words, messages) => {
    expect(messagesAnswer(messages, TODAY)).toBe(words);
  });

  const seen = (...rooms: [string, 'in' | 'out'][]): LeaseDetail['condition'] => ({
    notes: rooms.map(([room, moment]) => ({ room, moment })) as LeaseDetail['condition']['notes'],
    photos: [],
  });
  it.each<[string, LeaseDetail['condition']]>([
    ['2 rooms at move-in', seen(['Kitchen', 'in'], ['Kitchen', 'in'], ['Bath', 'in'])],
    ['1 room at move-in, 1 room at move-out', seen(['Kitchen', 'in'], ['Kitchen', 'out'])],
    ['No photos yet', seen()],
  ])('about the rooms: %s', (words, condition) => {
    expect(roomsAnswer(condition)).toBe(words);
  });

  const ad = (status: ListingDetail['status'], isOpen = false, site?: string) =>
    ({
      status,
      isOpen,
      posts: site ? [{ site, takenDownOn: null }] : [],
      gaps: [],
    }) as unknown as ListingDetail;
  it.each<[string, ListingDetail[]]>([
    ['Up on your yard sign', [ad('closed'), ad('posted', true)]],
    ['2 ads', [ad('draft'), ad('posted', true)]],
    ['Nothing for rent', [ad('closed')]],
    ['Closed, but still up on Zillow', [ad('closed'), ad('closed', false, 'Zillow')]],
  ])('about ads: %s', (words, listings) => {
    expect(adsAnswer(listings)).toBe(words);
  });

  it.each<[string, Signing[]]>([
    ['1 out to sign', [signing('out'), signing('done')]],
    ['Leases, notices, and more for Texas', [signing('done')]],
  ])('about all papers: %s', (words, signings) => {
    expect(outToSignAnswer(signings, new Date(`${TODAY}T18:00:00Z`))).toBe(words);
  });

  it.each<[string, Pick<Earnings, 'all'>]>([
    ['$512 a month, after everything', { all: { left: '6144.00', perMonth: '512.40' } }],
    ['$88 a month short, after everything', { all: { left: '-1056.00', perMonth: '-88.00' } }],
    ['No rent in 2026 yet', { all: null }],
  ])('about what is left: %s', (words, earnings) => {
    expect(makesAnswer({ year: 2026, ...earnings })).toBe(words);
  });

  it('about what was spent', () => {
    const one = { deductibleTotal: '1000.40', improvementTotal: '500.00', principalTotal: '0.00' };
    const summary = (properties: object[]) => ({ year: 2026, properties }) as YearSummary;
    const refund = { ...one, deductibleTotal: '-120.00', improvementTotal: '0.00' };
    const answers = [[one, one], [], [refund]].map((each) => spentAnswer(summary(each), 2026));
    expect(answers).toEqual(['$3,001 in 2026', 'Nothing in 2026 yet', '$120 back in 2026']);
  });

  const taxed = (verdict: string | null, protest?: string) =>
    ({
      case: verdict === null ? null : { verdict },
      roll: { taxYear: 2026 },
      protests: protest ? [{ taxYear: 2026, status: protest }] : [],
    }) as unknown as TaxOverview['properties'][number];
  it.each<[string, TaxOverview['properties']]>([
    ['1 worth protesting', [taxed('protest'), taxed('fair'), taxed(null)]],
    ['Looks fair', [taxed('fair'), taxed('fair'), taxed(null)]],
    ['Can’t tell', [taxed('unknown')]],
    ['Already capped', [taxed('capped')]],
    ['Nothing worth protesting', [taxed('fair'), taxed('capped')]],
    ['Nothing worth protesting', [taxed('protest', 'decided'), taxed('protest', 'dropped')]],
    ['1 worth protesting', [taxed('protest', 'filed'), taxed('protest', 'decided')]],
    ['Is the county charging too much?', [taxed(null)]],
  ])('about property tax: %s', (words, properties) => {
    expect(taxesAnswer(properties)).toBe(words);
  });

  it('about bank lines', () => {
    expect([bankAnswer(3), bankAnswer(0)]).toEqual(['3 lines to look at', 'Nothing to look at']);
  });

  it('is the same about repairs everywhere', () => {
    expect([repairsAnswer([repair('Sink', 'new')]), repairsAnswer([])]).toEqual(['Sink', 'Nothing to fix']);
  });

  const file = (kind: FileRecord['kind']) => ({ kind }) as FileRecord;
  it.each<[string, FileRecord[]]>([
    ['2 photos and 1 paper', [file('photo'), file('photo'), file('document')]],
    ['1 photo', [file('photo')]],
    ['None yet', []],
  ])('about files: %s', (words, files) => {
    expect(countOfFiles(files)).toBe(words);
  });
});
