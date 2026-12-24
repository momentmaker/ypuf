import { daysAfter } from '../shared/dates.ts';
import { longDay, weekday } from '../shared/format.ts';
import { dollars, fromCents, toCents } from '../shared/money.ts';
import type { Deduction, LeaseDetail } from '../shared/records.ts';
import type { Repair } from '../shared/repairs.ts';
import { firstNamesOf } from './rent.ts';

export interface Letter {
  subject: string;
  body: string;
}

interface About {
  lease: Pick<LeaseDetail, 'tenants' | 'place' | 'balance' | 'openSince' | 'rent' | 'endsOn' | 'deposit'>;
  /** Who signs it. */
  sender: string;
  today: string;
}

type Writer = (about: About) => Letter;

interface Addressed {
  lease: Pick<LeaseDetail, 'tenants' | 'place'>;
  sender: string;
}

const letter = (
  { lease, sender }: Addressed,
  subject: string,
  ...paragraphs: (string | false)[]
): Letter => ({
  subject,
  body: [`Hi ${firstNamesOf(lease.tenants)},`, ...paragraphs.filter(Boolean), `Thank you,\n${sender}`].join(
    '\n\n',
  ),
});

const reminder: Writer = (about) => {
  const { lease, today } = about;
  const since = lease.openSince === null ? '' : ` since ${longDay(lease.openSince, today)}`;
  return letter(
    about,
    `Rent for ${lease.place}`,
    `A quick note that ${dollars(lease.balance)} in rent has been open${since}.`,
    'If you already sent it, thank you, and please ignore this. If something came up, write back and tell me when I can expect it.',
  );
};

const renewal: Writer = (about) => {
  const { lease, today } = about;
  const ends = lease.endsOn === null ? '' : ` ends on ${longDay(lease.endsOn, today)}`;
  return letter(
    about,
    `Your lease at ${lease.place}`,
    `Your lease${ends || ' is up for a new term'}, and I’d be glad if you stayed.`,
    lease.endsOn !== null &&
      `I’d like to offer you another year, starting ${longDay(daysAfter(lease.endsOn, 1), today)}, at ${dollars(lease.rent)} a month.`,
    'Please let me know in the next two weeks whether that works for you.',
  );
};

const visit: Writer = (about) =>
  letter(
    about,
    `A visit to ${about.lease.place}`,
    'I’d like to stop by on [day] between [time] and [time] to [reason]. You don’t have to be there.',
    'If that time doesn’t work, tell me one that does.',
  );

const LETTERS = {
  reminder: { label: 'Rent reminder', write: reminder },
  renewal: { label: 'New lease offer', write: renewal },
  visit: { label: 'A visit', write: visit },
  own: { label: 'Something else', write: (about: About) => letter(about, '', '') },
} satisfies Record<string, { label: string; write: Writer }>;

export type LetterKind = keyof typeof LETTERS;

export const LETTER_KINDS = Object.entries(LETTERS).map(([kind, { label }]) => ({
  kind: kind as LetterKind,
  label,
}));

export const writeLetter = (kind: LetterKind, about: About): Letter => LETTERS[kind].write(about);

/** Lists what was kept and why, which many states ask for within a set number of days. */
export function depositLetter(about: About, deductions: Deduction[]): Letter {
  const { deposit, place } = about.lease;
  const kept = deductions.reduce((sum, { amount }) => sum + toCents(amount), 0);
  const returned = `I’m returning ${dollars(fromCents(toCents(deposit) - kept))} of your ${dollars(deposit)} deposit for ${place}.`;
  return letter(
    about,
    `Your deposit for ${place}`,
    kept === 0 ? `I’m returning your whole deposit of ${dollars(deposit)} for ${place}.` : returned,
    kept > 0 &&
      ['I kept:', ...deductions.map(({ what, amount }) => `- ${what}: ${dollars(amount)}`)].join('\n'),
    'All the best in your new home.',
  );
}

type Fixing = Pick<Repair, 'title' | 'vendor' | 'scheduledOn' | 'arrival' | 'doneOn'>;

export function repairLetter(about: Addressed & Pick<About, 'today'>, repair: Fixing): Letter {
  const { title, vendor, scheduledOn, arrival, doneOn } = repair;
  const write = (...paragraphs: string[]) => letter(about, `Repair: ${title}`, ...paragraphs);
  if (doneOn !== null) {
    return write(
      `The repair at ${about.lease.place} (“${title}”) should be fixed now.`,
      'If anything still isn’t right, write back and tell me.',
    );
  }
  if (scheduledOn === null) {
    return write(
      `Thank you for telling me about this: “${title}”.`,
      'I’m finding someone to fix it, and I’ll write again when I know the day.',
    );
  }
  const day = `${weekday(scheduledOn)}, ${longDay(scheduledOn, about.today)}`;
  return write(
    `Good news about this: “${title}”.`,
    `${vendor ?? 'Someone'} comes on ${day}${arrival ? `, ${arrival}` : ''}.`,
    'You don’t have to be there. If that day doesn’t work, tell me one that does.',
  );
}
