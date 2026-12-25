import { z } from 'zod';
import { isOnPremises } from '../shared/address.ts';
import type { Building } from '../shared/buildings.ts';
import { fromCents } from '../shared/money.ts';
import type { PropertyKind } from '../shared/records.ts';
import { daysUp, type SimilarHome } from '../shared/rents.ts';

const SERVICE = 'https://api.rentcast.io/v1/avm/rent/long-term';
const MOST_HOMES = 20;
/** Rents change with the seasons, so a home that nobody saw for longer says little. */
const SEEN_WITHIN_DAYS = 270;
const GIVE_UP_AFTER_MS = 20_000;

/** All that RentCast gets to know about a rental. */
export interface RentQuestion {
  street: string;
  city: string;
  state: string;
  zip: string;
  type: string;
  bedrooms: number | null;
  bathrooms: number | null;
  squareFeet: number | null;
}

/** What they call each kind of home. */
const TYPES: Record<Building, string> = {
  house: 'Single Family',
  townhouse: 'Townhouse',
  condo: 'Condo',
  manufactured: 'Manufactured',
  duplex: 'Multi-Family',
  triplex: 'Multi-Family',
  fourplex: 'Multi-Family',
  apartments: 'Apartment',
};

/** Null for a place that nobody lives in by the year. */
export function rentCastType(building: Building | null, kind: PropertyKind): string | null {
  if (kind !== 'single_family' && kind !== 'multi_family') return null;
  return TYPES[building ?? (kind === 'single_family' ? 'house' : 'duplex')];
}

/** Rejects when there is no answer. That still counts, because nobody knows whether they charge for it. */
export async function askRentCast(apiKey: string, question: RentQuestion): Promise<unknown> {
  const { street, city, state, zip, type, bedrooms, bathrooms, squareFeet } = question;
  const query = new URLSearchParams({
    address: `${street}, ${city}, ${state}, ${zip}`,
    propertyType: type,
    compCount: String(MOST_HOMES),
    daysOld: String(SEEN_WITHIN_DAYS),
  });
  if (bedrooms !== null) query.set('bedrooms', String(bedrooms));
  if (bathrooms !== null) query.set('bathrooms', String(bathrooms));
  if (squareFeet !== null) query.set('squareFootage', String(squareFeet));
  const response = await fetch(`${SERVICE}?${query}`, {
    headers: { 'X-Api-Key': apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(GIVE_UP_AFTER_MS),
  });
  // They don't know the address, or nothing like it was for rent.
  if (response.status === 404) return { comparables: [] };
  if (!response.ok) throw new Error(`RentCast answered ${response.status}`);
  return response.json();
}

const day = z
  .string()
  .regex(/^\d{4}-\d\d-\d\d/)
  .transform((moment) => moment.slice(0, 10));

const Comparable = z.object({
  formattedAddress: z.string().min(1).max(300),
  price: z.number().positive().max(1_000_000),
  bedrooms: z.number().nullish(),
  bathrooms: z.number().nullish(),
  squareFootage: z.number().nullish(),
  distance: z.number().nullish(),
  status: z.string().nullish(),
  listedDate: day.nullish(),
  removedDate: day.nullish(),
});

const Answer = z.object({ comparables: z.array(z.unknown()) });

/** Leaves out what doesn't make sense, and the rental itself, which may have been listed before. */
export function readComparables(answer: unknown, street: string, today: string): SimilarHome[] {
  const { comparables } = Answer.parse(answer);
  return comparables.flatMap((one) => {
    const { data } = Comparable.safeParse(one);
    if (!data || isOnPremises(data.formattedAddress, street)) return [];
    const isGone = data.status === 'Inactive' || data.removedDate != null;
    const listedOn = data.listedDate ?? null;
    return [
      {
        address: data.formattedAddress,
        rent: fromCents(Math.round(data.price * 100)),
        bedrooms: data.bedrooms ?? null,
        bathrooms: data.bathrooms ?? null,
        squareFeet: data.squareFootage ?? null,
        miles: data.distance == null ? null : Math.round(data.distance * 10) / 10,
        listedOn,
        days:
          isGone && data.removedDate == null
            ? null
            : daysUp({ listedOn, goneOn: data.removedDate ?? null }, today),
        isGone,
      },
    ];
  });
}
