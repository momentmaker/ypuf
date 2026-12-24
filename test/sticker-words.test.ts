import { describe, expect, it } from 'vitest';
import { alsoKnows, trashNote, wifiCode } from '../src/shared/sticker-words.ts';

const NOTHING = {
  trashDay: null,
  trashNotes: null,
  wifiName: null,
  wifiPassword: null,
  parking: null,
  howToPay: null,
};

describe('trash day', () => {
  it.each([
    ['2026-12-28', 'That’s tomorrow. Put the bins out tonight.'],
    ['2026-12-29', 'That’s today.'],
    ['2026-12-30', null],
    ['2027-01-04', 'That’s tomorrow. Put the bins out tonight.'],
  ])('on %s, a Tuesday pickup says %s', (today, note) => {
    expect(trashNote('Tuesday', today)).toBe(note);
  });

  it('comes the day after Saturday, too', () => {
    expect(trashNote('Sunday', '2026-12-26')).toBe('That’s tomorrow. Put the bins out tonight.');
  });
});

describe('the code that joins the Wi-Fi', () => {
  it('has the name and the password', () => {
    expect(wifiCode('Creek Guest', 'bluebonnet-42')).toBe('WIFI:T:WPA;S:Creek Guest;P:bluebonnet-42;;');
  });

  it('survives names with the characters that phones read as code', () => {
    expect(wifiCode('A;B:C', 'x\\y,"z"')).toBe('WIFI:T:WPA;S:A\\;B\\:C;P:x\\\\y\\,\\"z\\";;');
  });

  it('works without a password', () => {
    expect(wifiCode('Creek Guest', null)).toBe('WIFI:T:nopass;S:Creek Guest;;');
  });
});

describe('what else the printed sticker says is behind the code', () => {
  it('is nothing when nothing is filled in', () => {
    expect(alsoKnows(NOTHING)).toBeNull();
  });

  it('is everything that’s filled in', () => {
    const some = { ...NOTHING, trashDay: 'Tuesday', wifiName: 'Creek Guest', parking: 'Driveway' } as const;
    expect(alsoKnows(some)).toBe('It also knows trash day, the Wi-Fi, and where to park.');
  });

  it('has room for a single one', () => {
    expect(alsoKnows({ ...NOTHING, howToPay: 'Zelle' })).toBe('It also knows how to pay rent.');
  });
});
