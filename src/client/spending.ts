import { CATEGORIES, CATEGORY_IDS, type CategoryId, DEDUCTIBLE, isDeductible } from '../shared/categories.ts';
import { capitalize, listOf } from '../shared/format.ts';
import { fromCents, toCents } from '../shared/money.ts';
import type { NameTotal, PropertySummary } from '../shared/records.ts';
import { t } from '../shared/translate.ts';
import { NO_NAME } from './links.ts';

/** One line of a year's spending, with an amount for each property. */
export interface SpendingRow {
  key: string;
  label: string;
  /** Its line on the form. For one of the owner's names, words such as "Lines 7 and 14". */
  line: string | null;
  /** Null where nothing was spent. */
  amounts: (string | null)[];
  /** Finds the expenses behind it. */
  filter: { category?: CategoryId | typeof DEDUCTIBLE | null; name?: string };
}

export interface Spending {
  rows: SpendingRow[];
  totals: SpendingRow[];
}

type Summary = PropertySummary | undefined;

export const addUp = (amounts: (string | null)[]): string =>
  fromCents(amounts.reduce((cents, amount) => cents + toCents(amount ?? '0'), 0));

function onForm(summaries: Summary[], category: CategoryId): SpendingRow {
  return {
    key: category,
    label: CATEGORIES[category].label,
    line: CATEGORIES[category].scheduleELine,
    amounts: summaries.map((one) => one?.lines.find((line) => line.category === category)?.total ?? null),
    filter: { category },
  };
}

const isUsed = ({ amounts }: SpendingRow) => amounts.some((amount) => amount !== null);

const APART: Record<string, string> = {
  improvement: t`Improvements, depreciated over years`,
  principal: t`Loan principal and escrow, not deducted`,
};

/** The way Schedule E lists it: by line, with improvements and loan principal set apart. */
export function irsWay(summaries: Summary[]): Spending {
  const inOrder = (categories: CategoryId[]) =>
    categories.map((category) => onForm(summaries, category)).filter(isUsed);
  return {
    rows: inOrder(CATEGORY_IDS.filter(isDeductible)),
    totals: [
      {
        key: 'deductible',
        label: t`To deduct`,
        line: null,
        amounts: summaries.map((one) => one?.deductibleTotal ?? null),
        filter: { category: DEDUCTIBLE },
      },
      ...inOrder(['improvement', 'principal']).map((row) => ({ ...row, label: APART[row.key] ?? row.label })),
    ],
  };
}

const keyOf = ({ nameId, category }: NameTotal) => nameId ?? category ?? '';

/** Where the expenses under one name go on the form. */
function whereWords(categories: CategoryId[], isNamed: boolean): string {
  const lines = CATEGORY_IDS.filter((id) => categories.includes(id)).flatMap(
    (id) => CATEGORIES[id].scheduleELine ?? [],
  );
  return capitalize(
    [
      ...(lines.length > 0 ? [`${lines.length === 1 ? 'line' : 'lines'} ${listOf(lines)}`] : []),
      ...(categories.includes('improvement') ? [t`depreciated over years`] : []),
      ...(categories.includes('principal') ? [t`not deducted`] : []),
      ...(isNamed ? [] : [t`not named yet`]),
    ].join(t`, `),
  );
}

/** The same expenses under the owner's own names, largest first. Those without a name keep the form's. */
export function yourWay(summaries: Summary[]): Spending {
  const groups = Map.groupBy(
    summaries.flatMap((one) => one?.names ?? []),
    keyOf,
  );
  const rows = [...groups.entries()].flatMap(([key, group]): SpendingRow[] => {
    const [first] = group;
    if (!first) return [];
    return [
      {
        key,
        label: first.label,
        line: whereWords(
          group.flatMap(({ categories }) => categories),
          first.nameId !== null,
        ),
        amounts: summaries.map((one) => one?.names.find((name) => keyOf(name) === key)?.total ?? null),
        filter: { category: first.category, name: first.nameId ?? NO_NAME },
      },
    ];
  });
  return {
    rows: rows.toSorted((a, b) => toCents(addUp(b.amounts)) - toCents(addUp(a.amounts))),
    totals: [
      {
        key: 'all',
        label: t`All of it`,
        line: null,
        amounts: summaries.map((one) =>
          one ? addUp([one.deductibleTotal, one.improvementTotal, one.principalTotal]) : null,
        ),
        filter: {},
      },
    ],
  };
}
