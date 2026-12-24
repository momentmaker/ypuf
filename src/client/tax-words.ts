import { dollars } from '../shared/money.ts';
import { wholeDollars } from '../shared/packet.ts';
import {
  COUNTIES,
  type PropertyTaxes,
  type Protest,
  type Season,
  type TaxCaseSummary,
} from '../shared/taxes.ts';
import { dayName } from './format.ts';

type Taxes = PropertyTaxes<TaxCaseSummary>;

const percent = (value: number) => `${Math.abs(value)}%`;

export interface Words {
  title: string;
  text: string;
}

export function verdictWords({
  verdict,
  gapPercent,
  savings,
}: Pick<TaxCaseSummary, 'verdict' | 'gapPercent' | 'savings'>): Words {
  const lower = `Similar homes are valued ${percent(gapPercent ?? 0)} lower`;
  switch (verdict) {
    case 'protest':
      return { title: 'Worth protesting', text: `${lower}.` };
    case 'small':
      return {
        title: 'Close enough',
        text: `${lower}. A protest would save about ${wholeDollars(savings?.ifTheyAgree ?? 0)} a year, if they agree with all of it.`,
      };
    case 'capped':
      return { title: 'Already capped', text: `${lower}, but a cap already keeps your tax below that.` };
    case 'fair':
      return {
        title: 'Looks fair',
        text: 'Similar homes are valued the same or higher, so don’t protest over this.',
      };
    case 'unknown':
      return { title: 'Can’t tell', text: 'There aren’t enough homes like it to compare with.' };
  }
}

const HOUR = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });

/** The county writes the local time, so it is shown as it is written. */
export function momentName(moment: string, today: string): string {
  return `${dayName(moment, today)} at ${HOUR.format(new Date(`${moment}:00Z`)).replace(/\s/g, ' ')}`;
}

export function protestWords({ status, filedOn, hearingAt, resultValue }: Protest, today: string): string {
  switch (status) {
    case 'prepared':
      return 'Ready to sign and send';
    case 'filed':
      return filedOn ? `Filed ${dayName(filedOn, today)}` : 'Filed';
    case 'hearing':
      return hearingAt ? `Hearing ${momentName(hearingAt, today)}` : 'Waiting for the hearing';
    case 'decided':
      return resultValue ? `Settled at ${dollars(resultValue).replace(/\.00$/, '')}` : 'Settled';
    case 'dropped':
      return 'You let this one go';
  }
}

export function thisYearsProtest({ protests, roll }: Pick<Taxes, 'protests' | 'roll'>): Protest | null {
  return protests.find(({ taxYear }) => taxYear === roll?.taxYear) ?? null;
}

/** What a light in the window means here: there is something to file, and still time to do it. */
export function needsFiling(taxes: Taxes): boolean {
  if (!taxes.season?.isOpen) return false;
  const protest = thisYearsProtest(taxes);
  return protest ? protest.status === 'prepared' : taxes.case?.verdict === 'protest';
}

const NOT_MATCHED: Record<Exclude<PropertyTaxes['match'], 'chosen' | 'matched'>, Words> = {
  choose: { title: 'Which one is it?', text: 'The county has more than one home this could be.' },
  not_found: {
    title: 'Not found',
    text: 'The county writes this address some other way. Look it up once, and it stays.',
  },
  not_covered: {
    title: 'Not here yet',
    text: `ypuf knows ${Object.values(COUNTIES)
      .map(({ name }) => name)
      .join(' and ')} counties in Texas so far.`,
  },
  no_data: { title: 'No county data', text: 'Whoever runs this ypuf hasn’t loaded any county records yet.' },
};

export function standingWords(taxes: Taxes, today: string): Words {
  const protest = thisYearsProtest(taxes);
  if (taxes.match === 'chosen' || taxes.match === 'matched') {
    if (!taxes.case) return NOT_MATCHED.not_found;
    const words = verdictWords(taxes.case);
    return protest ? { title: protestWords(protest, today), text: words.text } : words;
  }
  return NOT_MATCHED[taxes.match];
}

export function seasonWords(season: Season, next: Season, today: string): string {
  if (season.isOpen)
    return `The last day to protest ${season.taxYear} values is ${dayName(season.deadline, today)}.`;
  return `The last day to protest ${season.taxYear} values was ${dayName(season.deadline, today)}. New ones come in April, and the next deadline is ${dayName(next.deadline, today)}.`;
}
