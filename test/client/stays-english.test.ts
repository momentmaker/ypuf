import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mortgageParts } from '../../src/client/split.ts';
import {
  depositLetter,
  freezeWarning,
  rentReminder,
  repairLetter,
  vendorNote,
  visitNotice,
  writeLetter,
} from '../../src/shared/letters.ts';
import { stickerWords } from '../../src/shared/sticker-words.ts';
import { speak } from '../../src/shared/translate.ts';
import { zh } from '../../src/shared/zh.ts';

const CHINESE = /[\u3000-\u9fff\uff00-\uffef]/;

beforeEach(() => speak(zh));
afterEach(() => speak(null));

const person = (name: string) => ({ name, email: null, phone: null });
const ABOUT = {
  lease: {
    tenants: [person('Priya Shah'), person('Tom Okafor')],
    place: 'Fourth Street, Unit B',
    balance: '100.00',
    openSince: '2026-12-01',
    rent: '1500.00',
    endsOn: '2027-02-28',
    deposit: '1500.00',
  },
  sender: 'Sam',
  today: '2026-12-24',
};
const REPAIR = {
  title: 'Sink leaks',
  vendor: 'Ray',
  scheduledOn: '2026-12-28',
  arrival: 'between 9 and noon',
  doneOn: null,
};
const FREEZE = { from: '2027-01-15T20:00', until: '2027-01-16T09:00', low: 19 };

describe('what a tenant gets while the owner reads ypuf in Chinese', () => {
  it.each([
    ['a rent reminder', rentReminder(ABOUT)],
    ['a new lease offer', writeLetter('renewal', ABOUT)],
    ['a letter about the deposit', depositLetter(ABOUT, [{ what: 'A cracked window', amount: '215.00' }])],
    ['a letter about a repair', repairLetter(ABOUT, REPAIR)],
    ['a visit notice', visitNotice(ABOUT, { ...REPAIR, isTheirs: true })],
    ['a freeze warning', freezeWarning(ABOUT, { freeze: FREEZE, waterShutoff: null, emergencyPhone: null })],
  ])('is %s in English', (_what, letter) => {
    expect(`${letter.subject}\n${letter.body}`).not.toMatch(CHINESE);
  });

  it('is a note for the plumber with the model number, in English', () => {
    // #when
    const note = vendorNote({
      vendor: 'Bluebonnet Plumbing',
      sender: 'Sam',
      property: { street: '18 Cedar Bend', city: 'Round Rock' },
      repair: { title: 'Water heater leaks', unit: 'B' },
      thing: {
        kind: 'water_heater',
        name: null,
        brand: 'Everwarm',
        model: 'EW-40',
        serial: 'A1409',
        madeOn: '2014-09',
      },
    });
    // #then
    expect(note).toBe(
      [
        'Hi Bluebonnet Plumbing,',
        'Can you look at this at 18 Cedar Bend, Unit B, Round Rock? “Water heater leaks”',
        'Water heater: Everwarm, model EW-40, serial number A1409, made in 2014.',
        'Thank you,\nSam',
      ].join('\n\n'),
    );
  });

  it('is a sticker with an English address, because they may read it to 911', () => {
    // #given
    const everyday = { trashDay: 'Monday' as const, trashNotes: null, wifiName: 'Oak', wifiPassword: null };
    const sticker = { ...everyday, parking: null, howToPay: 'Zelle' };
    // #then
    expect(stickerWords(sticker, { unit: 'B', address: '100 Main St' })).toEqual({
      address: 'Unit B, 100 Main St',
      more: 'It also knows trash day, the Wi-Fi, and how to pay rent.',
    });
  });
});

describe('what goes into the books while the owner reads ypuf in Chinese', () => {
  it('has the English names that ypuf uses when it splits a payment by itself', () => {
    expect(mortgageParts('p1').map(({ name }) => name)).toEqual([
      'Mortgage interest',
      'Loan principal',
      'Property tax',
      'Insurance',
    ]);
  });
});
