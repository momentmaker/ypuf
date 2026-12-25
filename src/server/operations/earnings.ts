import { z } from 'zod';
import type { CategoryId } from '../../shared/categories.ts';
import {
  type Earnings,
  emptyTime,
  monthsCounted,
  type PropertyEarnings,
  type Stay,
  type UsualCost,
} from '../../shared/earnings.ts';
import { fromCents, toCents } from '../../shared/money.ts';
import type { ClusterContext } from '../context.ts';
import { clusterRead } from '../operation.ts';
import { date, id, year } from './fields.ts';
import { dayFor } from './leases.ts';
import { rentReceived } from './rent.ts';

const LOAN: CategoryId[] = ['mortgage_interest', 'other_interest', 'principal'];

interface PropertyRow {
  id: string;
  lenderPays: number;
  /** The day of the first money in or out. */
  since: string | null;
}

interface SpentRow {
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

type StayRow = Stay & { propertyId: string };

async function load({ db, clusterId }: ClusterContext, forYear: number) {
  const [properties, spent, stays] = await db.batch([
    db
      .prepare(
        `SELECT p.id, COALESCE(s.lender_pays, 0) AS lenderPays,
           (SELECT min(day) FROM (
              SELECT min(spent_on) AS day FROM expenses WHERE property_id = p.id
              UNION ALL
              SELECT min(r.happened_on) FROM rent_entries r JOIN leases l ON l.id = r.lease_id
              WHERE l.property_id = p.id AND r.kind = 'payment')) AS since
         FROM properties p LEFT JOIN tax_settings s ON s.property_id = p.id
         WHERE p.cluster_id = ? ORDER BY p.created_at, p.rowid`,
      )
      .bind(clusterId),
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
      .bind(clusterId, String(forYear)),
    db
      .prepare(
        `SELECT property_id AS propertyId, unit_id AS unitId, starts_on AS startsOn, rent_cents AS rentCents,
                COALESCE(moved_out_on, CASE WHEN EXISTS (SELECT 1 FROM leases WHERE renews_id = l.id) THEN ends_on END)
                  AS lastDay
         FROM leases l WHERE cluster_id = ?`,
      )
      .bind(clusterId),
  ]);
  return {
    properties: (properties?.results ?? []) as PropertyRow[],
    spent: (spent?.results ?? []) as SpentRow[],
    stays: (stays?.results ?? []) as StayRow[],
  };
}

const add = (rows: SpentRow[], isCounted: (row: SpentRow) => boolean = () => true): number =>
  rows.filter(isCounted).reduce((sum, { cents }) => sum + cents, 0);

/**
 * Taxes and insurance that the lender paid. They went out with each loan payment, and are in the books again for the tax
 * form. While no tax is there, the escrow may be waiting for that, so insurance still counts as the owner's.
 */
function fromEscrow(spent: SpentRow[], escrow: number, lenderPaysTaxes: boolean): number {
  const isLenders = ({ isPaidByOwner }: SpentRow) => isPaidByOwner === 0;
  const taxes = add(spent, (row) => row.category === 'taxes' && (lenderPaysTaxes || isLenders(row)));
  const insurance = add(spent, (row) => row.category === 'insurance' && isLenders(row));
  const hasTaxes = spent.some(({ category }) => category === 'taxes');
  return Math.min(escrow, taxes + (hasTaxes ? insurance : 0));
}

interface Books {
  property: PropertyRow;
  spent: SpentRow[];
  stays: Stay[];
  rentCents: number;
  year: number;
  today: string;
}

function earningsOf({ property, spent, stays, rentCents, year: forYear, today }: Books): PropertyEarnings[] {
  const counted = monthsCounted({ year: forYear, today, since: property.since });
  if (counted === null || (rentCents === 0 && spent.length === 0)) return [];
  const { from, months } = counted;
  const escrow = add(spent, ({ isEscrow }) => isEscrow === 1);
  const paidFromEscrow = fromEscrow(spent, escrow, property.lenderPays === 1);
  const loan = add(spent, ({ category }) => LOAN.includes(category));
  const bought = spent.find(({ category }) => category === 'improvement');
  const improvements = bought?.cents ?? 0;
  const costs = add(spent) - loan - improvements - paidFromEscrow;
  const left = rentCents - costs - loan - improvements;
  const lastDay = `${forYear}-12-31`;
  const empty = emptyTime(stays, from, lastDay < today ? lastDay : today);
  const isThere = (wanted: CategoryId) =>
    escrow > 0 || spent.some(({ category, cents }) => category === wanted && cents > 0);
  const missing: UsualCost[] = [
    ...(isThere('taxes') ? [] : ['property_tax' as const]),
    ...(isThere('insurance') ? [] : ['insurance' as const]),
  ];
  const aMonth = (cents: number) => fromCents(Math.round(cents / months));
  return [
    {
      propertyId: property.id,
      rent: fromCents(rentCents),
      costs: fromCents(costs),
      loan: fromCents(loan),
      improvements: fromCents(improvements),
      left: fromCents(left),
      perMonth: aMonth(left),
      perMonthWithoutImprovements: improvements === 0 ? null : aMonth(left + improvements),
      onlyImprovement: bought?.payments === 1 ? bought.what : null,
      loanPaidDown: fromCents(
        add(spent, ({ category, isEscrow }) => category === 'principal' && isEscrow === 0),
      ),
      months,
      emptyDays: empty.days,
      emptyRent: fromCents(empty.cents),
      missing,
    },
  ];
}

export const earningsOperation = clusterRead({
  name: 'get_earnings',
  description:
    'What each rental really makes in a year, after every cost. That is the rent that came in minus costs, whole loan payments, and what was bought to last, also as an amount a month. Also how much the loan shrank, how long it stood empty, and which big costs are not in the books yet. By when the money moved, so it is not the taxable income: for that, use get_tax_worksheet.',
  input: z.strictObject({
    clusterId: id,
    year,
    today: date.optional().describe("The person's own date. Leave out to use UTC."),
  }),
  role: 'viewer',
  findCluster: async (_db, input) => input.clusterId,
  async read(ctx, input): Promise<Earnings> {
    const today = dayFor(ctx, input.today);
    const [{ properties, spent, stays }, rent] = await Promise.all([
      load(ctx, input.year),
      rentReceived(ctx, ctx.clusterId, input.year),
    ]);
    const houses = properties
      .flatMap((property) =>
        earningsOf({
          property,
          spent: spent.filter(({ propertyId }) => propertyId === property.id),
          stays: stays.filter(({ propertyId }) => propertyId === property.id),
          rentCents: rent.get(property.id) ?? 0,
          year: input.year,
          today,
        }),
      )
      .toSorted((a, b) => toCents(b.perMonth) - toCents(a.perMonth));
    const shared = add(spent, ({ propertyId }) => propertyId === null);
    const mostMonths = Math.max(1, ...houses.map(({ months }) => months));
    const total = (part: 'left' | 'perMonth') => houses.reduce((sum, house) => sum + toCents(house[part]), 0);
    return {
      year: input.year,
      all:
        houses.length === 0
          ? null
          : {
              left: fromCents(total('left') - shared),
              perMonth: fromCents(total('perMonth') - Math.round(shared / mostMonths)),
            },
      properties: houses,
      shared: fromCents(shared),
    };
  },
});
