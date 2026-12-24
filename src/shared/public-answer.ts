import { dayName } from './format.ts';
import { wholeDollars } from './packet.ts';
import { readable } from './street.ts';
import { COUNTIES, type PublicAnswer, type PublicHome } from './taxes.ts';
import { t } from './translate.ts';

/** What to tell someone about their county value, on the page and in an email. */
export function headlineOf({ verdict, home, opinion }: PublicAnswer): string {
  if (verdict === 'protest') return t`${wholeDollars(home.marketValue - (opinion ?? 0))} too high.`;
  return {
    small: t`Close enough.`,
    capped: t`Your cap has it covered.`,
    fair: t`Looks fair.`,
    unknown: t`Hard to say.`,
  }[verdict];
}

export function standingOf({ home, taxYear, opinion, range, comparedWith }: PublicAnswer): string {
  const value = t`${COUNTIES[home.county].name} County values ${readable(home.address)} at ${wholeDollars(home.marketValue)} for ${taxYear}.`;
  if (opinion === null || !range) return value;
  return t`${value} The middle of ${comparedWith} homes like it is ${wholeDollars(opinion)}, and they run from ${wholeDollars(range[0])} to ${wholeDollars(range[1])}.`;
}

export function whatItMeans(
  { verdict, savings, season, nextSeason, comparedWith }: PublicAnswer,
  today: string,
): string {
  const next = t`the next deadline is ${dayName(nextSeason.deadline, today)}`;
  if (verdict === 'protest') {
    const saving = t`Protesting could save about ${wholeDollars(savings?.usually ?? 0)} a year.`;
    return season.isOpen
      ? t`${saving} The last day is ${dayName(season.deadline, today)}.`
      : t`${saving} It’s too late for ${season.taxYear}, but new values come in April, and ${next}.`;
  }
  if (verdict === 'unknown') return t`There aren’t enough homes like it nearby to hold it up against.`;
  if (comparedWith > 0 && verdict !== 'capped')
    return t`Nothing to protest here. We’ll all look again in April, and ${next}.`;
  return t`Homes like it are lower, but a cap already keeps the tax below that.`;
}

/** Takes the address along, so nobody has to type it twice. */
export function signUpPath({ address, city, zip }: PublicHome): string {
  const known = new URLSearchParams({
    street: readable(address),
    city: readable(city ?? ''),
    state: 'TX',
    zip: zip ?? '',
  });
  return `/sign-in?${new URLSearchParams({ next: `/properties/new?${known}` })}`;
}
