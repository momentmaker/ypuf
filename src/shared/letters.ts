import { unitWords } from './buildings.ts';
import { daysAfter } from './dates.ts';
import { type Equipment, equipmentName } from './equipment.ts';
import { listOf, longDay, weekday } from './format.ts';
import { dollars, fromCents, toCents } from './money.ts';
import type { Deduction, LeaseDetail, Property, Tenant } from './records.ts';
import type { Repair } from './repairs.ts';
import { t, writeIn } from './translate.ts';
import { type Freeze, freezeNight, freezeSpan } from './weather.ts';

export interface Letter {
  subject: string;
  body: string;
}

interface About {
  lease: Pick<LeaseDetail, 'tenants' | 'place' | 'balance' | 'openSince' | 'rent' | 'endsOn' | 'deposit'>;
  /** Who signs it. */
  sender: string;
  today: string;
  /** For the offer of a new lease. Leave out to keep the rent. */
  newRent?: string;
}

type Writer = (about: About) => Letter;

interface Addressed {
  lease: Pick<LeaseDetail, 'tenants' | 'place'>;
  sender: string;
}

export const firstNamesOf = (tenants: Tenant[]): string =>
  listOf(tenants.map(({ name }) => name.split(' ')[0] ?? name));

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

/** Tenants get English, whatever language the owner's page is in. */
const inEnglish =
  <Facts extends unknown[]>(write: (...facts: Facts) => Letter) =>
  (...facts: Facts): Letter =>
    writeIn(null, () => write(...facts));

/** How every rent reminder starts, so that the last one can be found again. */
export const REMINDER_SUBJECT = 'Rent for ';

export const rentReminder = inEnglish(
  (about: Addressed & { lease: Pick<LeaseDetail, 'balance' | 'openSince'>; today: string }): Letter => {
    const { lease, today } = about;
    const since = lease.openSince === null ? '' : ` since ${longDay(lease.openSince, today)}`;
    return letter(
      about,
      `${REMINDER_SUBJECT}${lease.place}`,
      `A quick note that ${dollars(lease.balance)} in rent has been open${since}.`,
      'If you already sent it, thank you, and please ignore this. If something came up, write back and tell me when I can expect it.',
    );
  },
);

const renewal: Writer = (about) => {
  const { lease, today, newRent } = about;
  const rent = newRent ?? lease.rent;
  const more = toCents(rent) - toCents(lease.rent);
  const ends = lease.endsOn === null ? '' : ` ends on ${longDay(lease.endsOn, today)}`;
  return letter(
    about,
    `Your lease at ${lease.place}`,
    `Your lease${ends || ' is up for a new term'}, and I’d be glad if you stayed.`,
    lease.endsOn !== null &&
      `I’d like to offer you another year, starting ${longDay(daysAfter(lease.endsOn, 1), today)}, at ${dollars(rent)} a month.`,
    lease.endsOn === null &&
      newRent !== undefined &&
      `I’d like to offer you a lease for a whole year, at ${dollars(rent)} a month.`,
    more > 0 && `That’s ${dollars(fromCents(more))} more a month than now.`,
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
  reminder: { label: t`Rent reminder`, write: rentReminder },
  renewal: { label: t`New lease offer`, write: renewal },
  visit: { label: t`A visit`, write: visit },
  own: { label: t`Something else`, write: (about: About) => letter(about, '', '') },
} satisfies Record<string, { label: string; write: Writer }>;

export type LetterKind = keyof typeof LETTERS;

export const LETTER_KINDS = Object.entries(LETTERS).map(([kind, { label }]) => ({
  kind: kind as LetterKind,
  label,
}));

export const writeLetter = inEnglish((kind: LetterKind, about: About): Letter => LETTERS[kind].write(about));

/** Lists what was kept and why, which many states ask for within a set number of days. */
export const depositLetter = inEnglish((about: About, deductions: Deduction[]): Letter => {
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
});

export interface HomeInAFreeze {
  freeze: Freeze;
  /** From this home's sticker. */
  waterShutoff: string | null;
  emergencyPhone: string | null;
}

/** Follows what the City of Austin and Austin Water tell people to do. */
export const freezeWarning = inEnglish(
  (about: Addressed, { freeze, waterShutoff, emergencyPhone }: HomeInAFreeze): Letter => {
    const call = emergencyPhone === null ? 'tell me right away' : `call ${emergencyPhone}`;
    return letter(
      about,
      `A hard freeze is coming ${freezeNight(freeze)}`,
      `It will get down to ${freeze.low}° at ${about.lease.place}, ${freezeSpan(freeze)}. Here’s how to keep the pipes from bursting:`,
      [
        '- Take the hoses off outdoor faucets, and cover the faucets with a towel or a foam cover.',
        '- Open the cabinet doors under sinks, so warm air gets to the pipes.',
        '- Let one cold tap trickle while it’s freezing.',
        '- Keep the heat on, even if you go away.',
      ].join('\n'),
      waterShutoff === null
        ? `If a pipe bursts, turn off the water where it comes into your home, then ${call}.`
        : `If a pipe bursts, turn off the water first. Here’s where: ${waterShutoff.replace(/\.$/, '')}. Then ${call}.`,
    );
  },
);

const dayAndTime = (scheduledOn: string, arrival: string | null, today: string): string =>
  `${weekday(scheduledOn)}, ${longDay(scheduledOn, today)}${arrival ? `, ${arrival}` : ''}`;

const PICK_A_DAY = 'You don’t have to be there. If that day doesn’t work, tell me one that does.';

type Fixing = Pick<Repair, 'title' | 'vendor' | 'scheduledOn' | 'arrival' | 'doneOn'>;

export const repairLetter = inEnglish((about: Addressed & Pick<About, 'today'>, repair: Fixing): Letter => {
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
  return write(
    `Good news about this: “${title}”.`,
    `${vendor ?? 'Someone'} comes on ${dayAndTime(scheduledOn, arrival, about.today)}.`,
    PICK_A_DAY,
  );
});

interface ForVendor {
  vendor: string | null;
  sender: string;
  property: Pick<Property, 'street' | 'city'>;
  repair: Pick<Repair, 'title' | 'unit'>;
  thing: Pick<Equipment, 'kind' | 'name' | 'brand' | 'model' | 'serial' | 'madeOn'>;
}

/** What someone who fixes things wants to know before they drive out. */
export const vendorNote = ({ vendor, sender, property, repair, thing }: ForVendor): string =>
  writeIn(null, () => {
    const where = [property.street, repair.unit && unitWords(repair.unit), property.city].filter(Boolean);
    const { brand, model, serial, madeOn } = thing;
    const facts = [
      brand,
      model && `model ${model}`,
      serial && `serial number ${serial}`,
      madeOn && `made in ${madeOn.slice(0, 4)}`,
    ].filter(Boolean);
    return [
      `Hi${vendor ? ` ${vendor}` : ''},`,
      `Can you look at this at ${where.join(', ')}? “${repair.title}”`,
      facts.length > 0 && `${equipmentName(thing)}: ${facts.join(', ')}.`,
      `Thank you,\n${sender}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  });

export interface Visit {
  vendor: string;
  scheduledOn: string;
  arrival: string | null;
  /** They're the one who reported it. */
  isTheirs: boolean;
}

/** Can go out without a person reading it, so it leaves out what the tenant or an AI wrote about the repair. */
export const visitNotice = inEnglish(
  (about: Addressed & { today: string }, { vendor, scheduledOn, arrival, isTheirs }: Visit): Letter => {
    const { place } = about.lease;
    return letter(
      about,
      `A repair at ${place}`,
      `${vendor} comes to ${place} on ${dayAndTime(scheduledOn, arrival, about.today)}, for ${isTheirs ? 'the repair you reported' : 'a repair'}.`,
      PICK_A_DAY,
    );
  },
);
