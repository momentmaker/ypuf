import type { CategoryId } from './categories.ts';
import type { AssetKind } from './depreciation.ts';
import { DE_MINIMIS_CENTS, IRS_PAGES, type IrsPage, ROUTINE_YEARS, SMALL_TAXPAYER } from './irs.ts';
import { dollars, fromCents } from './money.ts';
import { t } from './translate.ts';

/** Things a person can say about a bigger cost. Together they are what the IRS asks. */
export const WORK_FACTS = {
  loose: t`It’s something on its own, like a fridge, a washer, or furniture`,
  old_problem: t`It fixed something that was already wrong when you bought the place`,
  better: t`It made the place bigger, stronger, or better than it was, like a new room or better windows`,
  replaced: t`It replaced all or most of something big: the roof, the plumbing, the wiring, the heating and cooling`,
  new_use: t`It turned the place into something else, like a garage into an apartment`,
  routine: t`It’s upkeep you expected to do more than once in ${ROUTINE_YEARS} years`,
} as const;

export type WorkFact = keyof typeof WORK_FACTS;

export const WORK_FACT_IDS = Object.keys(WORK_FACTS) as [WorkFact, ...WorkFact[]];

/** What was spent on one building this year, against the most a small owner can deduct at once. */
export interface WorkOnBuilding {
  spentCents: number;
  limitCents: number;
}

export interface WayToDeductNow {
  title: string;
  words: string;
}

export interface Advice {
  leansTo: 'repair' | 'improvement' | 'own_item';
  headline: string;
  because: string;
  /** The IRS's own word for the reason. Null for an ordinary repair. */
  rule: 'betterment' | 'restoration' | 'adaptation' | 'routine maintenance' | null;
  category: CategoryId;
  depreciatesAs: AssetKind | null;
  waysToDeductNow: WayToDeductNow[];
  page: IrsPage;
}

type Leaning = Pick<Advice, 'leansTo' | 'because' | 'rule'>;

const ALL_AT_ONCE = t`Line 14, all in the year you paid it.`;

function lean(facts: ReadonlySet<WorkFact>): Leaning {
  if (facts.has('loose')) {
    return {
      leansTo: 'own_item',
      rule: null,
      because: t`Appliances, carpet, and furniture aren’t part of the building. Their cost is spread over 5 years, often with a big first-year deduction.`,
    };
  }
  if (facts.has('old_problem')) {
    return {
      leansTo: 'improvement',
      rule: 'betterment',
      because: t`Fixing what was wrong before you owned it counts as part of what the place cost you.`,
    };
  }
  if (facts.has('better')) {
    return {
      leansTo: 'improvement',
      rule: 'betterment',
      because: t`It left you with more than you had before, not just the same place in working order.`,
    };
  }
  if (facts.has('new_use')) {
    return {
      leansTo: 'improvement',
      rule: 'adaptation',
      because: t`The place now does something it wasn’t meant for when you started renting it out.`,
    };
  }
  if (facts.has('replaced') && facts.has('routine')) {
    return {
      leansTo: 'repair',
      rule: 'routine maintenance',
      because: t`Even a big replacement can be upkeep, if you expected to do it more than once in ${ROUTINE_YEARS} years when you first rented the place out.`,
    };
  }
  if (facts.has('replaced')) {
    return {
      leansTo: 'improvement',
      rule: 'restoration',
      because: t`Replacing a whole roof or system makes that part new again. Fixing a piece of it would be a repair.`,
    };
  }
  return {
    leansTo: 'repair',
    rule: facts.has('routine') ? 'routine maintenance' : null,
    because: t`It kept the place working the way it already did.`,
  };
}

const HEADLINES: Record<Advice['leansTo'], string> = {
  repair: t`This sounds like a repair.`,
  improvement: t`This sounds like an improvement.`,
  own_item: t`This sounds like an item of its own.`,
};

function waysToDeductNow(cents: number, building: WorkOnBuilding | null): WayToDeductNow[] {
  const ways: WayToDeductNow[] = [];
  if (cents <= DE_MINIMIS_CENTS) {
    ways.push({
      title: t`It was ${dollars(fromCents(DE_MINIMIS_CENTS)).replace('.00', '')} or less`,
      words: t`You can choose, one year at a time, to deduct costs this small right away. It takes a short statement with your tax return, and it has to cover every cost like it that year. The IRS calls it the de minimis safe harbor.`,
    });
  }
  if (building && building.spentCents <= building.limitCents) {
    ways.push({
      title: t`You spent little on this building this year`,
      words: t`All the work on it comes to ${dollars(fromCents(building.spentCents))}. Up to ${dollars(fromCents(building.limitCents))}, a small landlord can choose to deduct all of it, improvements too. The IRS calls it the safe harbor for small taxpayers.`,
    });
  }
  return ways;
}

/** What the answers point to. The owner decides, and their tax preparer has the last word. */
export function adviseOnWork(
  facts: Iterable<WorkFact>,
  cents: number,
  building: WorkOnBuilding | null = null,
): Advice {
  const leaning = lean(new Set(facts));
  const isRepair = leaning.leansTo === 'repair';
  return {
    ...leaning,
    headline: HEADLINES[leaning.leansTo],
    because: isRepair ? `${leaning.because} ${ALL_AT_ONCE}` : leaning.because,
    category: isRepair ? 'repairs' : 'improvement',
    depreciatesAs: isRepair ? null : leaning.leansTo === 'own_item' ? 'five_year' : 'building',
    waysToDeductNow: isRepair ? [] : waysToDeductNow(cents, building),
    page: IRS_PAGES.repairs,
  };
}

/** The most that can be spent on a building in a year to deduct it all at once. Null when it cost too much. */
export function smallTaxpayerLimit(buildingCents: number): number | null {
  const { mostBuildingCents, mostSpentCents, shareOfBuilding } = SMALL_TAXPAYER;
  if (buildingCents <= 0 || buildingCents > mostBuildingCents) return null;
  return Math.min(Math.round(buildingCents * shareOfBuilding), mostSpentCents);
}

const BIG_WORK =
  /\b(roof|siding|foundation|hvac|furnace|a\/?c|air condition\w*|water heater|windows?|floor(ing|s)?|carpet|deck|fence|driveway|remodel\w*|renovat\w*|addition|rewir\w*|repip\w*|replac\w*|install\w*|new)\b/i;
const SMALL_FIX = /\b(repair\w*|fix\w*|patch\w*|leak\w*|clog\w*|unclog\w*|servic\w*|tune[- ]?up|clean\w*)\b/i;
const WORTH_ASKING_CENTS = 500_00;

interface WorkCost {
  category: CategoryId | '';
  cents: number;
  /** Everything the owner wrote about it. */
  words: string;
}

const UPKEEP: (CategoryId | '')[] = ['repairs', 'cleaning_maintenance'];

/** Whether it is worth asking if this cost is under the right name. */
export function mayBeOther({ category, cents, words }: WorkCost): 'improvement' | 'repair' | null {
  if (UPKEEP.includes(category)) {
    if (cents > DE_MINIMIS_CENTS) return 'improvement';
    return cents >= WORTH_ASKING_CENTS && BIG_WORK.test(words) ? 'improvement' : null;
  }
  return category === 'improvement' && cents > 0 && SMALL_FIX.test(words) ? 'repair' : null;
}
