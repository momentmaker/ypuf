import type { CountyHome, TaxCase, TaxCaseSummary, Verdict } from '../../shared/taxes.ts';
import { buildingRate, compare, median } from './compare.ts';
import { CLEAR_GAP_PERCENT, oddsFor } from './odds.ts';

/** Dollars a year. Less than this isn't worth an owner's afternoon. */
const WORTH_THE_TROUBLE = 100;

const yearlyTax = (value: number, taxRate: number): number => Math.round((value * taxRate) / 100);

function judge(home: CountyHome, opinion: number, gapPercent: number, saving: number): Verdict {
  if (gapPercent <= 0) return 'fair';
  if (gapPercent < CLEAR_GAP_PERCENT) return 'small';
  if (opinion >= home.appraisedValue) return 'capped';
  return saving < WORTH_THE_TROUBLE ? 'small' : 'protest';
}

/**
 * Whether the county treats this home worse than similar homes, under Texas Tax Code section 41.43(b)(3).
 * Market values are compared with market values, because caps differ from owner to owner. Only what the owner
 * pays tax on now can be saved, so a cap makes the savings smaller.
 */
export function buildCase(home: CountyHome, neighbors: readonly CountyHome[], taxRate: number): TaxCase {
  const comparison = compare(home, neighbors);
  if (!comparison) {
    return {
      verdict: 'unknown',
      home,
      buildingRate: buildingRate(home),
      closeness: null,
      found: 0,
      comparables: [],
      opinion: null,
      gapPercent: null,
      savings: null,
      odds: null,
    };
  }
  const opinion = median(comparison.comparables.map((other) => other.adjustedValue));
  const gapPercent = Math.round(((home.marketValue - opinion) / home.marketValue) * 1000) / 10;
  const odds = oddsFor(gapPercent);
  const below = (value: number) => Math.max(0, home.appraisedValue - value);
  const usualValue = Math.round(home.marketValue * (1 - (odds?.usualCutPercent ?? 0) / 100));
  const savings = {
    ifTheyAgree: yearlyTax(below(opinion), taxRate),
    usually: yearlyTax(below(Math.max(opinion, usualValue)), taxRate),
  };
  return {
    verdict: judge(home, opinion, gapPercent, savings.ifTheyAgree),
    home,
    buildingRate: buildingRate(home),
    ...comparison,
    opinion,
    gapPercent,
    savings,
    odds,
  };
}

/** The value on the owner's own notice counts, even when the county's list has moved on since. */
export function atNoticeValue(home: CountyHome, noticeValue: number | null): CountyHome {
  if (noticeValue === null) return home;
  const isCapped = home.appraisedValue < home.marketValue;
  const appraisedValue = isCapped ? Math.min(home.appraisedValue, noticeValue) : noticeValue;
  return { ...home, marketValue: noticeValue, appraisedValue };
}

export function summarize({ comparables: _, ...summary }: TaxCase): TaxCaseSummary {
  return summary;
}
