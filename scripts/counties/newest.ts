import type { Roll } from './parcel.ts';

/** Values that a district has put online. */
export type Offer = Pick<Roll, 'taxYear' | 'stage'>;

/**
 * Both districts mail most notices by the middle of April. Their spring values can be online long before that:
 * Williamson had the ones for 2027 in December 2026. Until an owner has a notice, there is nothing to protest.
 */
const NOTICES_ARE_OUT = '04-15';

const rank = ({ taxYear, stage }: Offer): number => taxYear * 2 + (stage === 'certified' ? 1 : 0);

const isOut = ({ taxYear, stage }: Offer, today: string): boolean =>
  stage === 'certified' || today >= `${taxYear}-${NOTICES_ARE_OUT}`;

/** The newest values that aren't loaded yet. Null when there is nothing new. */
export function worthLoading<Found extends Offer>(
  offers: readonly Found[],
  loaded: Offer | null,
  today: string,
): Found | null {
  const newer = offers.filter((offer) => isOut(offer, today) && (!loaded || rank(offer) > rank(loaded)));
  return newer.toSorted((a, b) => rank(b) - rank(a))[0] ?? null;
}
