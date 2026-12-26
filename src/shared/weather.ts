import { MS_PER_HOUR } from './dates.ts';
import { weekday } from './format.ts';
import type { Letter } from './letters.ts';
import { say, t } from './translate.ts';

export const SKIES = ['clear', 'clouds', 'rain', 'storm', 'snow', 'fog'] as const;

export type SkyKind = (typeof SKIES)[number];

/** Cold enough, for long enough, to burst pipes in a house built for Texas. */
export interface Freeze {
  /** Moments that carry the local time, such as "2026-12-24T21:00:00-06:00". */
  from: string;
  until: string;
  /** The lowest it gets, in degrees Fahrenheit. */
  low: number;
}

export interface ToWarn {
  leaseId: string;
  propertyId: string;
  place: string;
  tenants: { name: string; email: string | null; phone: string | null }[];
  /** What draft_usual_message would write to them. */
  letter: Letter;
  /** When they were told about this freeze. */
  toldAt: string | null;
}

/** The weather at rentals near each other. */
export interface LocalWeather {
  propertyIds: string[];
  sky: SkyKind;
  /** In degrees Fahrenheit. */
  temperature: number;
  freeze: Freeze | null;
  /** Everyone who lives there now, when a freeze is coming. */
  tenants: ToWarn[];
}

/** Rentals in different areas get a slightly different forecast. The coldest one speaks for all of them. */
export function coldest(weather: LocalWeather[]): Freeze | undefined {
  return weather.flatMap(({ freeze }) => freeze ?? []).toSorted((a, b) => a.low - b.low)[0];
}

const EVENING = 17;
const MORNING = 11;

const dayAt = (moment: string) => moment.slice(0, 10);
const hourAt = (moment: string) => Number(moment.slice(11, 13));

function dayBefore(day: string): string {
  return new Date(Date.parse(day) - 24 * MS_PER_HOUR).toISOString().slice(0, 10);
}

/** "9 PM", in the time of the place itself. */
export function hourWords(moment: string): string {
  const hour = hourAt(moment);
  if (hour === 0) return t`midnight`;
  if (hour === 12) return t`noon`;
  return hour < 12 ? t`${hour} AM` : t`${hour - 12} PM`;
}

/** The way people say it: a freeze that starts at 2 AM on Saturday is on Friday night. */
export function freezeNight({ from }: Freeze): string {
  const hour = hourAt(from);
  if (hour >= EVENING) return t`${say(weekday(dayAt(from)))} night`;
  if (hour < MORNING) return t`${say(weekday(dayBefore(dayAt(from))))} night`;
  return say(weekday(dayAt(from)));
}

const dayAndHour = (moment: string) => t`${say(weekday(dayAt(moment)))} at ${hourWords(moment)}`;

export const freezeSpan = ({ from, until }: Freeze): string =>
  t`from ${dayAndHour(from)} to ${dayAndHour(until)}`;
