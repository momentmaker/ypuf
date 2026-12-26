import { describe, expect, it } from 'vitest';
import {
  billsAnswer,
  countOfFiles,
  houseAnswer,
  leaseSentence,
  messagesAnswer,
  moneyAnswer,
  papersAnswer,
  type Renters,
  rentalSentence,
  roomsAnswer,
  tenantsAnswer,
} from '../../src/client/answers.ts';
import type { PropertyEarnings } from '../../src/shared/earnings.ts';
import type { Equipment } from '../../src/shared/equipment.ts';
import type { Bill, FileRecord, Lease, LeaseDetail, Message } from '../../src/shared/records.ts';
import type { Repair } from '../../src/shared/repairs.ts';
import type { Signing } from '../../src/shared/signing.ts';

const TODAY = '2026-12-26';
const lease = (names: string[], more: Partial<Lease> = {}): Lease =>
  ({
    tenants: names.map((name) => ({ name, email: null, phone: null })),
    unitId: null,
    unit: null,
    startsOn: '2026-01-01',
    movedOutOn: null,
    isLate: false,
    balance: '0.00',
    openSince: null,
    nextRentOn: '2027-01-01',
    renewedById: null,
    ...more,
  }) as Lease;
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
  ])('%s', (words, renters) => {
    expect(rentalSentence(renters, TODAY)).toBe(words);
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
    ['A new lease follows this one.', lease(['Dana Ruiz'], { renewedById: 'next' })],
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

  const signing = (status: Signing['status']) => ({ status, title: 'Pet agreement' }) as Signing;
  it.each<[string, FileRecord[], Signing[]]>([
    ['Pet agreement is out to sign', [], [signing('out'), signing('done')]],
    ['2 out to sign', [], [signing('out'), signing('out')]],
    ['1 signed, 1 paper', [{ kind: 'document' } as FileRecord], [signing('done'), signing('taken_back')]],
    ['1 signed', [], [signing('done')]],
    ['None yet', [], []],
  ])('about papers: %s', (words, files, signings) => {
    expect(papersAnswer(files, signings)).toBe(words);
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

  const file = (kind: FileRecord['kind']) => ({ kind }) as FileRecord;
  it.each<[string, FileRecord[]]>([
    ['2 photos and 1 paper', [file('photo'), file('photo'), file('document')]],
    ['1 photo', [file('photo')]],
    ['None yet', []],
  ])('about files: %s', (words, files) => {
    expect(countOfFiles(files)).toBe(words);
  });
});
