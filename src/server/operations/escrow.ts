import type { CategoryId } from '../../shared/categories.ts';
import { fromCents } from '../../shared/money.ts';
import type { YearSummary } from '../../shared/records.ts';
import type { ClusterContext } from '../context.ts';

export interface SpentRow {
  propertyId: string | null;
  category: CategoryId;
  /** What the lender sets aside for taxes and insurance. */
  isEscrow: number;
  /** From a bill or a bank statement, so the owner paid it. What a lender paid is typed in. */
  isPaidByOwner: number;
  cents: number;
  payments: number;
  /** What one of them was for. */
  what: string | null;
}

export const selectSpent = (db: D1Database, clusterId: string, inYear: number): D1PreparedStatement =>
  db
    .prepare(
      `SELECT e.property_id AS propertyId, e.category,
              e.category = 'principal' AND instr(lower(COALESCE(n.name, '')), 'escrow') > 0 AS isEscrow,
              e.category IN ('taxes', 'insurance') AND (EXISTS (SELECT 1 FROM bills WHERE expense_id = e.id)
                OR EXISTS (SELECT 1 FROM bank_lines WHERE expense_id = e.id)) AS isPaidByOwner,
              sum(e.amount_cents) AS cents, count(DISTINCT COALESCE(e.payment_id, e.id)) AS payments,
              max(COALESCE(e.description, n.name)) AS what
       FROM expenses e LEFT JOIN expense_names n ON n.id = e.name_id
       WHERE e.cluster_id = ? AND substr(e.spent_on, 1, 4) = ? GROUP BY 1, 2, 3, 4`,
    )
    .bind(clusterId, String(inYear));

export const add = (rows: SpentRow[], isCounted: (row: SpentRow) => boolean = () => true): number =>
  rows.filter(isCounted).reduce((sum, { cents }) => sum + cents, 0);

/** What the lender set aside. */
export const escrowIn = (spent: SpentRow[]): number => add(spent, ({ isEscrow }) => isEscrow === 1);

/**
 * Taxes and insurance that the lender paid. They went out with each loan payment, and are in the books again for the tax
 * form. While no tax is there, the escrow may be waiting for that, so insurance still counts as the owner's.
 */
export function fromEscrow(spent: SpentRow[], lenderPaysTaxes: boolean): number {
  const isLenders = ({ isPaidByOwner }: SpentRow) => isPaidByOwner === 0;
  const taxes = add(spent, (row) => row.category === 'taxes' && (lenderPaysTaxes || isLenders(row)));
  const insurance = add(spent, (row) => row.category === 'insurance' && isLenders(row));
  const hasTaxes = spent.some(({ category }) => category === 'taxes');
  return Math.min(escrowIn(spent), taxes + (hasTaxes ? insurance : 0));
}

/** How much of a year's taxes and insurance went out with the loan payments, for each rental where any did. */
export async function paidFromEscrow(
  { db, clusterId }: ClusterContext,
  inYear: number,
): Promise<YearSummary['paidFromEscrow']> {
  const [spent, lenders] = await db.batch([
    selectSpent(db, clusterId, inYear),
    db
      .prepare(
        `SELECT s.property_id AS propertyId FROM tax_settings s JOIN properties p ON p.id = s.property_id
         WHERE p.cluster_id = ? AND s.lender_pays = 1`,
      )
      .bind(clusterId),
  ]);
  const lenderPays = new Set(
    ((lenders?.results ?? []) as { propertyId: string }[]).map((one) => one.propertyId),
  );
  const byProperty = Map.groupBy((spent?.results ?? []) as SpentRow[], ({ propertyId }) => propertyId);
  return [...byProperty].flatMap(([propertyId, rows]) => {
    const cents = propertyId === null ? 0 : fromEscrow(rows, lenderPays.has(propertyId));
    return propertyId === null || cents === 0 ? [] : [{ propertyId, amount: fromCents(cents) }];
  });
}
