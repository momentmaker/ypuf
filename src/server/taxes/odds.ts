import type { Odds } from '../../shared/taxes.ts';

/**
 * How it went for owners in Williamson County in 2026, by how far the county's value was above similar homes.
 * They protested without an agent, on homes without a homestead exemption, and showed up. Made by
 * `node scripts/protest-odds.ts` from the results on https://data.wcad.org. Travis publishes none ypuf can read.
 */
const RESULTS: readonly (Odds & { fromGapPercent: number })[] = [
  {
    fromGapPercent: 10,
    protests: 96,
    loweredPercent: 71,
    usualCutPercent: 8.7,
    lowCutPercent: 3.3,
    highCutPercent: 13.7,
  },
  {
    fromGapPercent: 3,
    protests: 212,
    loweredPercent: 65,
    usualCutPercent: 3.9,
    lowCutPercent: 2,
    highCutPercent: 8.9,
  },
];

/** Below this, owners did no better than those with no gap at all: 48% of both were lowered. */
export const CLEAR_GAP_PERCENT = 3;

export function oddsFor(gapPercent: number): Odds | null {
  const result = RESULTS.find(({ fromGapPercent }) => gapPercent >= fromGapPercent);
  if (!result) return null;
  const { fromGapPercent: _, ...odds } = result;
  return odds;
}
