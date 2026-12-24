import { dayName } from './format.ts';
import { wholeDollars } from './packet.ts';
import { readable } from './street.ts';
import { COUNTIES, type PublicAnswer, type PublicHome } from './taxes.ts';

/** What to tell someone about their county value, on the page and in an email. */
export function headlineOf({ verdict, home, opinion }: PublicAnswer): string {
  if (verdict === 'protest') return `${wholeDollars(home.marketValue - (opinion ?? 0))} too high.`;
  return {
    small: 'Close enough.',
    capped: 'Your cap has it covered.',
    fair: 'Looks fair.',
    unknown: 'Hard to say.',
  }[verdict];
}

export function standingOf({ home, taxYear, opinion, range, comparedWith }: PublicAnswer): string {
  const value = `${COUNTIES[home.county].name} County values ${readable(home.address)} at ${wholeDollars(home.marketValue)} for ${taxYear}.`;
  if (opinion === null || !range) return value;
  return `${value} The middle of ${comparedWith} homes like it is ${wholeDollars(opinion)}, and they run from ${wholeDollars(range[0])} to ${wholeDollars(range[1])}.`;
}

export function whatItMeans(
  { verdict, savings, season, nextSeason, comparedWith }: PublicAnswer,
  today: string,
): string {
  const next = `the next deadline is ${dayName(nextSeason.deadline, today)}`;
  if (verdict === 'protest') {
    const saving = `Protesting could save about ${wholeDollars(savings?.usually ?? 0)} a year.`;
    return season.isOpen
      ? `${saving} The last day is ${dayName(season.deadline, today)}.`
      : `${saving} It’s too late for ${season.taxYear}, but new values come in April, and ${next}.`;
  }
  if (verdict === 'unknown') return 'There aren’t enough homes like it nearby to hold it up against.';
  if (comparedWith > 0 && verdict !== 'capped')
    return `Nothing to protest here. We’ll all look again in April, and ${next}.`;
  return 'Homes like it are lower, but a cap already keeps the tax below that.';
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
