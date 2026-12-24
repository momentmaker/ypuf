import type { CategoryId, DEDUCTIBLE } from '../shared/categories.ts';
import { ApiError } from './api.ts';

const THIS_SITE = 'https://this-site.invalid';

/** Only a path on this site, so a crafted link cannot send someone elsewhere after they sign in. */
export function safePath(path: string | null): string {
  if (!path?.startsWith('/') || !URL.canParse(path, THIS_SITE)) return '/';
  const { origin, pathname, search, hash } = new URL(path, THIS_SITE);
  return origin === THIS_SITE ? `${pathname}${search}${hash}` : '/';
}

/** Scripts and data would run here instead of taking the person back to their app. */
const UNSAFE_PROTOCOLS = ['javascript:', 'data:', 'blob:', 'vbscript:'];

export function safeReturn(url: string | undefined, here: string): string {
  const target = url && URL.canParse(url, here) ? new URL(url, here) : null;
  if (!target || UNSAFE_PROTOCOLS.includes(target.protocol)) {
    throw new ApiError('internal', 'That app gave an address we can’t open. Start again there.');
  }
  return target.href;
}

export function placeName(redirect: string | null): string | null {
  if (!redirect || !URL.canParse(redirect)) return null;
  const { protocol, hostname } = new URL(redirect);
  if (['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return 'an app on this computer';
  return protocol === 'https:' ? hostname : 'an app on this device';
}

/** Starts a lease for a rental, or for one of its units. */
export const newLeasePath = (propertyId: string, unitId: string | null): string =>
  `/leases/new?${new URLSearchParams({ property: propertyId, ...(unitId ? { unit: unitId } : {}) })}`;

/** Starts the ad for a rental, or for one of its units. */
export const newListingPath = (propertyId: string, unitId: string | null): string =>
  `/listings?${new URLSearchParams({ for: propertyId, ...(unitId ? { unit: unitId } : {}) })}`;

interface ExpenseFilter {
  cluster: string;
  year: number | 'all';
  property?: string | null | undefined;
  category?: CategoryId | typeof DEDUCTIBLE | undefined;
}

/** The expenses behind an amount. */
export function expensesPath({ cluster, year, property, category }: ExpenseFilter): string {
  const filter = new URLSearchParams({ cluster, year: String(year) });
  if (property) filter.set('property', property);
  if (category) filter.set('category', category);
  return `/expenses?${filter}`;
}
