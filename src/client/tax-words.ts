import { dayName, listOf, wholeAmount } from '../shared/format.ts';
import { toCents } from '../shared/money.ts';
import { wholeDollars } from '../shared/packet.ts';
import {
  COUNTIES,
  type PropertyTaxes,
  type Protest,
  type Season,
  type TaxCaseSummary,
} from '../shared/taxes.ts';
import { t } from '../shared/translate.ts';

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
  const lower = t`Similar homes are valued ${percent(gapPercent ?? 0)} lower`;
  switch (verdict) {
    case 'protest':
      return { title: t`Worth protesting`, text: `${lower}.` };
    case 'small':
      return {
        title: t`Close enough`,
        text: t`${lower}. A protest would save about ${wholeDollars(savings?.ifTheyAgree ?? 0)} a year, if they agree with all of it.`,
      };
    case 'capped':
      return { title: t`Already capped`, text: t`${lower}, but a cap already keeps your tax below that.` };
    case 'fair':
      return {
        title: t`Looks fair`,
        text: t`Similar homes are valued the same or higher, so don’t protest over this.`,
      };
    case 'unknown':
      return { title: t`Can’t tell`, text: t`There aren’t enough homes like it to compare with.` };
  }
}

const HOUR = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });

/** The county writes the local time, so it is shown as it is written. */
export function momentName(moment: string, today: string): string {
  return t`${dayName(moment, today)} at ${HOUR.format(new Date(`${moment}:00Z`)).replace(/\s/g, ' ')}`;
}

export function protestWords({ status, filedOn, hearingAt, resultValue }: Protest, today: string): string {
  switch (status) {
    case 'prepared':
      return t`Ready to sign and send`;
    case 'filed':
      return filedOn ? t`Filed ${dayName(filedOn, today)}` : t`Filed`;
    case 'hearing':
      return hearingAt ? t`Hearing ${momentName(hearingAt, today)}` : t`Waiting for the hearing`;
    case 'decided':
      return resultValue ? t`Settled at ${wholeAmount(resultValue)}` : t`Settled`;
    case 'dropped':
      return t`You let this one go`;
  }
}

export function thisYearsProtest({ protests, roll }: Pick<Taxes, 'protests' | 'roll'>): Protest | null {
  return protests.find(({ taxYear }) => taxYear === roll?.taxYear) ?? null;
}

/** How far a settled protest brought the value down, in whole dollars. */
export function valueTakenOff(taxes: Taxes): number {
  const protest = thisYearsProtest(taxes);
  if (!taxes.case || protest?.status !== 'decided' || !protest.resultValue) return 0;
  return Math.max(0, Math.round(taxes.case.home.marketValue - toCents(protest.resultValue) / 100));
}

/** Worth protesting, and the owner hasn't settled it or let it go. */
export function isWorthProtesting(taxes: Taxes): boolean {
  const status = thisYearsProtest(taxes)?.status;
  return taxes.case?.verdict === 'protest' && status !== 'decided' && status !== 'dropped';
}

/** Which one runs out first, among those still to file. A late notice gives its home more time. */
export function nearestSeason(all: Taxes[]): Season | null {
  const seasons = (some: Taxes[]) =>
    some.flatMap(({ season }) => season ?? []).sort((a, b) => a.deadline.localeCompare(b.deadline));
  return seasons(all.filter(needsFiling))[0] ?? seasons(all)[0] ?? null;
}

/** What a light in the window means here: there is something to file, and still time to do it. */
export function needsFiling(taxes: Taxes): boolean {
  if (!taxes.season?.isOpen) return false;
  const protest = thisYearsProtest(taxes);
  return protest ? protest.status === 'prepared' : taxes.case?.verdict === 'protest';
}

const NOT_MATCHED: Record<Exclude<PropertyTaxes['match'], 'chosen' | 'matched'>, Words> = {
  choose: { title: t`Which one is it?`, text: t`The county has more than one home this could be.` },
  not_found: {
    title: t`Not found`,
    text: t`The county writes this address some other way. Look it up once, and it stays.`,
  },
  not_covered: {
    title: t`Not here yet`,
    text: t`ypuf knows ${listOf(Object.values(COUNTIES).map(({ name }) => name))} counties in Texas so far.`,
  },
  no_data: {
    title: t`No county data`,
    text: t`Whoever runs this ypuf hasn’t loaded any county records yet.`,
  },
};

function sayTheDifference(taxes: Taxes): string {
  const less = valueTakenOff(taxes);
  return less > 0 ? t`That’s ${wholeDollars(less)} less than the county wanted.` : t`It stayed where it was.`;
}

export function standingWords(taxes: Taxes, today: string): Words {
  const protest = thisYearsProtest(taxes);
  if (taxes.match === 'chosen' || taxes.match === 'matched') {
    if (!taxes.case) return NOT_MATCHED.not_found;
    const words = verdictWords(taxes.case);
    if (!protest) return words;
    return {
      title: protestWords(protest, today),
      text: protest.status === 'decided' ? sayTheDifference(taxes) : words.text,
    };
  }
  return NOT_MATCHED[taxes.match];
}

export function seasonWords(season: Season, next: Season, today: string): string {
  if (season.isOpen)
    return t`The last day to protest ${season.taxYear} values is ${dayName(season.deadline, today)}.`;
  return t`The last day to protest ${season.taxYear} values was ${dayName(season.deadline, today)}. New ones come in April, and the next deadline is ${dayName(next.deadline, today)}.`;
}
