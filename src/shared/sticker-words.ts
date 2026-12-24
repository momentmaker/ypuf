import { daysAfter } from './dates.ts';
import { listOf, weekday } from './format.ts';
import type { EverydayWords, Weekday } from './repairs.ts';

/** What to add to the day the trash is picked up. Null when it's further away than tomorrow. */
export function trashNote(trashDay: Weekday, today: string): string | null {
  if (weekday(today) === trashDay) return 'That’s today.';
  return weekday(daysAfter(today, 1)) === trashDay ? 'That’s tomorrow. Put the bins out tonight.' : null;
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
    trashDay && 'trash day',
    wifiName && 'the Wi-Fi',
    parking && 'where to park',
    howToPay && 'how to pay rent',
  ].filter((one) => one !== null);
  return known.length === 0 ? null : `It also knows ${listOf(known)}.`;
}
