import { listOf } from './format.ts';
import { dollars } from './money.ts';
import { plural, t } from './translate.ts';

/** What goes ahead in one cluster without asking. ypuf sends the messages itself, and an AI may, too. */
export interface HouseRules {
  clusterId: string;
  /** Rent reminders go out this many days after rent was due. Null for none. */
  reminderDays: number | null;
  /** Null asks every time. */
  repairs: RepairRule | null;
  /** Tenants hear who comes to fix something, and when. */
  tellsOfVisits: boolean;
  /** Tenants may be told that a hard freeze is coming, once for each freeze. */
  warnsOfFreeze: boolean;
  /** Whoever hasn't signed a paper after a few days hears from ypuf, once. */
  remindsSigners: boolean;
  /** The owner's own words, for the AI to read. ypuf can't check them. */
  notes: string | null;
  /** Null until someone writes the first rule. */
  updatedAt: string | null;
}

export interface RepairRule {
  /** The most one repair may cost. */
  limit: string;
  vendors: { id: string; name: string }[];
}

export const MOST_REMINDER_DAYS = 28;
/** Days between two reminders about the same rent. */
export const REMINDER_GAP_DAYS = 5;
/** After this many about the same rent, a person has to take over. */
export const MOST_REMINDERS = 3;
/** More than this in seven days, and the AI asks again. */
export const BOOKINGS_A_WEEK = 3;

export const reminderRuleWords = (days: number): string =>
  t`Rent reminders, ${plural(days, 'day')} after it was due`;

export const FREEZE_RULE_WORDS = t`Freeze warnings`;

export const VISIT_RULE_WORDS = t`Who comes for a repair, and when`;

export const repairRuleWords = ({ limit, vendors }: RepairRule): string =>
  t`Repairs up to ${dollars(limit)} with ${listOf(vendors.map(({ name }) => name))}`;

const TIME_WORDS = new Set(
  'after afternoon am and around at before between by early evening from in late midday morning noon or pm the to until'.split(
    ' ',
  ),
);
const CLOCK_TIME = /^\d{1,2}(:\d{2})?$/;

/** True for "between 9 and noon". False when the words say anything besides a time. */
export function isOnlyATime(words: string): boolean {
  const tokens = words
    .toLowerCase()
    .replace(/\.(?=m|\s|$)/g, '')
    .replace(/(\d)([ap]m)\b/g, '$1 $2')
    .split(/[\s,–-]+/)
    .filter(Boolean);
  return tokens.length <= 10 && tokens.every((token) => TIME_WORDS.has(token) || CLOCK_TIME.test(token));
}

/** One message that the rules would send right now. */
export interface DueMessage {
  leaseId: string;
  place: string;
  tenants: string[];
  /** Email addresses. Empty when no tenant has one, and then nothing goes out. */
  to: string[];
  subject: string;
  body: string;
}
