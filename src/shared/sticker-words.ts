import { unitWords } from './buildings.ts';
import { daysAfter } from './dates.ts';
import { listOf, weekday } from './format.ts';
import type { EverydayWords, Weekday } from './repairs.ts';
import { t, writeIn } from './translate.ts';

/** What to add to the day the trash is picked up. Null when it's further away than tomorrow. */
export function trashNote(trashDay: Weekday, today: string): string | null {
  if (weekday(today) === trashDay) return t`That’s today.`;
  return weekday(daysAfter(today, 1)) === trashDay ? t`That’s tomorrow. Put the bins out tonight.` : null;
}

const escaped = (text: string) => text.replace(/[\\;,:"]/g, '\\$&');

/** What a phone's camera reads to join a network. */
export function wifiCode(name: string, password: string | null): string {
  const lock = password === null ? 'T:nopass' : 'T:WPA';
  const key = password === null ? '' : `P:${escaped(password)};`;
  return `WIFI:${lock};S:${escaped(name)};${key};`;
}

/** What the code on a printed sticker opens, besides the repair report. */
export function alsoKnows({ trashDay, wifiName, parking, howToPay }: EverydayWords): string | null {
  const known = [
    trashDay && t`trash day`,
    wifiName && t`the Wi-Fi`,
    parking && t`where to park`,
    howToPay && t`how to pay rent`,
  ].filter((one) => one !== null);
  return known.length === 0 ? null : t`It also knows ${listOf(known)}.`;
}

export interface StickerPlace {
  /** Null when the whole place is one rental. */
  unit: string | null;
  address: string;
}

/** For the printed sticker, which is in English like everything a tenant gets. Emergency services ask for the address. */
export function stickerWords(
  sticker: EverydayWords,
  { unit, address }: StickerPlace,
): { address: string; more: string | null } {
  return writeIn(null, () => ({
    address: unit === null ? address : `${unitWords(unit)}, ${address}`,
    more: alsoKnows(sticker),
  }));
}
