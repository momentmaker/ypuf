import type { CategoryId, DEDUCTIBLE } from '../shared/categories.ts';
import { t } from '../shared/translate.ts';
import { ApiError } from './api.ts';
import type { WayBack } from './ui/places.ts';

const THIS_SITE = 'https://this-site.invalid';

/** Only a path on this site, so a crafted link cannot send someone elsewhere after they sign in. */
export function safePath(path: string | null): string {
  if (!path?.startsWith('/') || !URL.canParse(path, THIS_SITE)) return '/';
  const { origin, pathname, search, hash } = new URL(path, THIS_SITE);
  return origin === THIS_SITE ? `${pathname}${search}${hash}` : '/';
}

/** Scripts and data would run here instead of taking the person back to their app. */
const UNSAFE_PROTOCOLS = ['javascript:', 'data:', 'blob:', 'vbscript:'];

export function safeReturn(url: string | null | undefined, here: string): string {
  const target = url && URL.canParse(url, here) ? new URL(url, here) : null;
  if (!target || UNSAFE_PROTOCOLS.includes(target.protocol)) {
    throw new ApiError('internal', t`That app gave an address we can’t open. Start again there.`);
  }
  return target.href;
}

export function placeName(redirect: string | null): string | null {
  if (!redirect || !URL.canParse(redirect)) return null;
  const { protocol, hostname } = new URL(redirect);
  if (['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return t`an app on this computer`;
  return protocol === 'https:' ? hostname : t`an app on this device`;
}

/** For a link's state: the page it leads to goes back here, and not to where it usually does. */
export const backTo = (to: string, label: string, state?: object): { back: WayBack } => ({
  back: { to, label, state },
});

export const backToRent = (clusterId: string): { back: WayBack } =>
  backTo(`/rent?${new URLSearchParams({ cluster: clusterId })}`, t`Rent`);

export const bankPath = (clusterId: string): string =>
  `/rent/bank?${new URLSearchParams({ cluster: clusterId })}`;

/** Starts a lease for a rental, or for one of its units. */
export const newLeasePath = (propertyId: string, unitId: string | null): string =>
  `/leases/new?${new URLSearchParams({ property: propertyId, ...(unitId ? { unit: unitId } : {}) })}`;

/** Starts the ad for a rental, or for one of its units. */
export const newListingPath = (propertyId: string, unitId: string | null): string =>
  `/listings?${new URLSearchParams({ for: propertyId, ...(unitId ? { unit: unitId } : {}) })}`;
/** In place of a name's id: only expenses without one. */
export const NO_NAME = 'none';

interface ExpenseFilter {
  cluster: string;
  year: number | 'all';
  property?: string | null | undefined;
  category?: CategoryId | typeof DEDUCTIBLE | null | undefined;
  /** The id of one of the owner's own names, or `NO_NAME`. */
  name?: string | undefined;
  vendor?: string | undefined;
  receipt?: 'missing' | undefined;
  /** The one to show first. */
  expense?: string | undefined;
}

/** The expenses behind an amount. */
export function expensesPath({ cluster, year, ...filters }: ExpenseFilter): string {
  const params = new URLSearchParams({ cluster, year: String(year) });
  for (const [name, value] of Object.entries(filters)) if (value) params.set(name, value);
  return `/expenses?${params}`;
}

/** Opens a new text with the words in it. The odd "?&" is what both iPhones and Android phones take. */
export const textLink = (phone: string, body: string): string =>
  `sms:${phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(body)}`;
