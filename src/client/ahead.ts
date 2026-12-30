import { placeWords } from '../shared/buildings.ts';
import { monthsAfter } from '../shared/dates.ts';
import { type Equipment, equipmentName } from '../shared/equipment.ts';
import { longDay, monthOfYear, wholeAmount } from '../shared/format.ts';
import { taxReturnDue } from '../shared/irs.ts';
import { firstNamesOf } from '../shared/letters.ts';
import { fromCents } from '../shared/money.ts';
import type { Bill, Lease } from '../shared/records.ts';
import type { Repair } from '../shared/repairs.ts';
import type { RecordMatch, TaxOverview } from '../shared/taxes.ts';
import { known, plural, t } from '../shared/translate.ts';
import { coldest, type LocalWeather } from '../shared/weather.ts';
import { billGroups } from './bills.ts';
import { nextRentCents } from './months.ts';
import { costThing, repairThing } from './pictures.ts';
import type { ThingName } from './ui/thing-names.ts';

/** Everything that has a day. */
export interface Ahead {
  clusterId: string;
  bills: Bill[];
  leases: Lease[];
  repairs: Repair[];
  things: Equipment[];
  taxes: TaxOverview | undefined;
  /** Everywhere that the account has a rental, so also for other clusters. */
  weather: LocalWeather[];
  /** What each property of the cluster is called, by its id. */
  names: ReadonlyMap<string, string>;
}

export interface Stop {
  key: string;
  on: string;
  thing: ThingName;
  name: string;
  about: string;
  to: string;
  isLate: boolean;
}

type Found = Omit<Stop, 'key' | 'isLate'>;

const MONTHS_IN_SIGHT = 12;

const placeOf = (propertyId: string | null, { names }: Ahead): string =>
  (propertyId === null ? null : names.get(propertyId)) ?? t`Every home`;

/** Without the cluster, these pages open with the first one. */
const pathIn = ({ clusterId }: Ahead, path: string): string =>
  `${path}?${new URLSearchParams({ cluster: clusterId })}`;

/** Whatever the bank pays by itself isn't anything to get ready for. */
function billStops(ahead: Ahead): Found[] {
  const open = ahead.bills.filter(({ expenseId, paysItself }) => expenseId === null && !paysItself);
  return billGroups(open).flatMap(({ bills, total }) => {
    const [first] = bills;
    if (!first) return [];
    const { title, category, dueOn, propertyId } = first;
    const where = bills.length > 1 ? plural(bills.length, 'home') : placeOf(propertyId, ahead);
    return {
      on: dueOn,
      thing: costThing(category, title),
      name: known(title),
      about: [total, where].filter(Boolean).join(t`, `),
      to: pathIn(ahead, '/bills'),
    };
  });
}

const DEADLINE_NAMES = {
  deposit: (who: string) => t`${who}: settle the deposit`,
  rekey: (who: string) => t`${who}: change the locks`,
} as const;

function leaseStops({ leases }: Ahead, today: string): Found[] {
  return leases.flatMap((lease) => {
    const { id, tenants, place, startsOn, endsOn, leftOn, renewedOn, renewsId, deadlines } = lease;
    const who = firstNamesOf(tenants);
    const stop = (on: string, thing: ThingName, name: string): Found => ({
      on,
      thing,
      name,
      about: placeWords(place),
      to: `/leases/${id}`,
    });
    const isEnding = endsOn !== null && endsOn >= today && leftOn === null && renewedOn === null;
    return [
      ...(startsOn > today && renewsId === null ? [stop(startsOn, 'boxes', t`${who} moves in`)] : []),
      ...(leftOn !== null && leftOn > today ? [stop(leftOn, 'boxes', t`${who} moves out`)] : []),
      ...(isEnding ? [stop(endsOn, 'papers', t`${who}’s lease ends`)] : []),
      ...deadlines.flatMap(({ kind, due }) =>
        kind === 'deposit' || kind === 'rekey'
          ? [stop(due, kind === 'deposit' ? 'bank' : 'padlock', DEADLINE_NAMES[kind](who))]
          : [],
      ),
    ];
  });
}

/** Only the next one, because it's the same every month. */
function rentStop(ahead: Ahead): Found[] {
  const [next] = ahead.leases.flatMap(({ nextRentOn }) => nextRentOn ?? []).toSorted();
  if (next === undefined) return [];
  const cents = ahead.leases
    .filter(({ nextRentOn }) => nextRentOn === next)
    .reduce((sum, lease) => sum + nextRentCents(lease), 0);
  const about = wholeAmount(fromCents(cents));
  return [{ on: next, thing: 'door', name: t`Rent day`, about, to: pathIn(ahead, '/rent') }];
}

const repairStops = (ahead: Ahead): Found[] =>
  ahead.repairs.flatMap((repair) => {
    const { id, title, vendor, status, scheduledOn, propertyId } = repair;
    if (status !== 'scheduled' || scheduledOn === null) return [];
    return {
      on: scheduledOn,
      thing: repairThing(repair),
      name: t`${vendor ?? t`Someone`} comes`,
      about: [known(title), placeOf(propertyId, ahead)].join(t`, `),
      to: `/repairs/${id}`,
    };
  });

const warrantyStops = (ahead: Ahead, today: string): Found[] =>
  ahead.things.flatMap((one) => {
    const { propertyId, warrantyUntil } = one;
    if (warrantyUntil === null || warrantyUntil < today) return [];
    const name = known(equipmentName(one));
    return {
      on: warrantyUntil,
      thing: costThing('repairs', equipmentName(one)),
      name: t`Warranty ends: ${name}`,
      about: placeOf(propertyId, ahead),
      to: `/properties/${propertyId}#book`,
    };
  });

const HAS_COUNTY: RecordMatch[] = ['chosen', 'matched'];

function taxStops(ahead: Ahead, today: string): Found[] {
  const { taxes, leases } = ahead;
  const lastYear = Number(today.slice(0, 4)) - 1;
  const year = taxReturnDue(lastYear) >= today ? lastYear : lastYear + 1;
  const taxReturn: Found[] =
    leases.length === 0
      ? []
      : [
          {
            on: taxReturnDue(year),
            thing: 'calculator',
            name: t`Tax return`,
            about: t`For ${year}`,
            to: pathIn(ahead, `/tax-time/${year}`),
          },
        ];
  if (!taxes?.properties.some(({ match }) => HAS_COUNTY.includes(match))) return taxReturn;
  const { deadline, taxYear } = taxes.nextSeason;
  const hearings = taxes.properties.flatMap(({ propertyId, protests }) =>
    protests.flatMap(({ hearingAt, status, taxYear: isFor }) =>
      hearingAt !== null && status === 'hearing'
        ? [{ propertyId, on: hearingAt.slice(0, 10), about: t`${isFor} property tax` }]
        : [],
    ),
  );
  return [
    ...taxReturn,
    {
      on: deadline,
      thing: 'courthouse',
      name: t`Last day to protest`,
      about: t`${taxYear} property tax`,
      to: '/taxes',
    },
    ...hearings.map(
      ({ propertyId, on, about }): Found => ({
        on,
        thing: 'courthouse',
        name: t`Protest hearing`,
        about,
        to: `/taxes/${propertyId}`,
      }),
    ),
  ];
}

function freezeStop({ weather, names }: Ahead): Found[] {
  const freeze = coldest(weather.filter(({ propertyIds }) => propertyIds.some((id) => names.has(id))));
  if (!freeze) return [];
  return [
    {
      on: freeze.from.slice(0, 10),
      thing: 'snowflake',
      name: t`Hard freeze`,
      about: t`Down to ${freeze.low}°`,
      to: '/freeze',
    },
  ];
}

/** Everything with a day in the next year, the nearest first. What is late comes before that. */
export function stopsAhead(ahead: Ahead, today: string): Stop[] {
  const last = monthsAfter(today, MONTHS_IN_SIGHT);
  return [
    ...freezeStop(ahead),
    ...repairStops(ahead),
    ...rentStop(ahead),
    ...billStops(ahead),
    ...leaseStops(ahead, today),
    ...warrantyStops(ahead, today),
    ...taxStops(ahead, today),
  ]
    .filter(({ on }) => on <= last)
    .toSorted((a, b) => a.on.localeCompare(b.on))
    .map((stop, i) => ({ ...stop, key: `${i} ${stop.to} ${stop.name}`, isLate: stop.on < today }));
}

export interface MonthAhead {
  title: string;
  stops: Stop[];
}

/** The signs along the road. */
export function monthsAhead(stops: Stop[], today: string): MonthAhead[] {
  const title = ({ on, isLate }: Stop) => (isLate ? t`Late` : monthOfYear(on, today));
  return [...Map.groupBy(stops, title)].map(([month, here]) => ({ title: month, stops: here }));
}

export function aheadHeading(stops: Stop[], today: string): string {
  const next = stops.find(({ isLate }) => !isLate);
  if (!next) return t`Nothing ahead for now.`;
  return next.on === today ? t`Today: ${next.name}.` : t`Next: ${next.name}, ${longDay(next.on, today)}.`;
}
