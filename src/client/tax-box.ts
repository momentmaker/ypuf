import { t } from '../shared/translate.ts';
import type { CheckKind, YearEndCheck } from '../shared/year-end.ts';
import type { ThingName } from './ui/thing-names.ts';

type Asked = Pick<YearEndCheck, 'id' | 'isAnswered'>;

/** One at a time. What somebody skips comes back after the others. */
export function nextQuestion<Check extends Asked>(checks: Check[], skipped: readonly string[]): Check | null {
  const open = checks.filter(({ isAnswered }) => !isAnswered);
  return open.find(({ id }) => !skipped.includes(id)) ?? open[0] ?? null;
}

const MOST_PAPERS = 7;

/** One paper for each answer, or as many as fit. The last one only goes in with the last answer. */
export function papersIn(checks: Asked[]): { inside: number; all: number } {
  const answered = checks.filter(({ isAnswered }) => isAnswered).length;
  const all = Math.min(MOST_PAPERS, checks.length);
  const share = checks.length === 0 ? 0 : (answered / checks.length) * all;
  return { inside: Math.floor(share), all };
}

export const QUESTION_THINGS: Record<CheckKind, ThingName> = {
  no_insurance: 'umbrella',
  no_property_tax: 'courthouse',
  skipped_month: 'week',
  whole_mortgage: 'bank',
  may_be_improvement: 'toolbox',
  may_be_repair: 'toolbox',
  no_receipt: 'receipt',
  no_property: 'receipt',
  contractor: 'person',
  depreciation: 'house',
  small_costs: 'bag',
  small_landlord: 'house',
  mileage: 'car',
};

/** What the owner says when it's fine the way it is. */
export const FINE_WORDS: Record<CheckKind, string> = {
  no_insurance: t`That’s right`,
  no_property_tax: t`That’s right`,
  skipped_month: t`There was no bill`,
  whole_mortgage: t`It’s only the interest`,
  may_be_improvement: t`It’s fine there`,
  may_be_repair: t`It’s fine there`,
  no_receipt: t`I don’t have one`,
  no_property: t`Leave them shared`,
  contractor: t`It’s taken care of`,
  depreciation: t`My tax preparer does that`,
  small_costs: t`I’ll ask my tax preparer`,
  small_landlord: t`I’ll ask my tax preparer`,
  mileage: t`No driving`,
};
