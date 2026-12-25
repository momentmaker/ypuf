import { CATEGORIES, type CategoryId } from '../../shared/categories.ts';
import { fromCents } from '../../shared/money.ts';
import type { TaxWorksheet } from '../../shared/tax-time.ts';
import type { AccountContext } from '../context.ts';
import { execute } from '../execute.ts';
import { type ExportedFile, safeName, uniqueNames } from '../export.ts';
import { type ContentType, FILE_TYPES } from '../files.ts';

export interface PackExpense {
  id: string;
  /** Null for a cost that all of the rentals share. */
  propertyId: string | null;
  spentOn: string;
  cents: number;
  category: CategoryId;
  vendor: string | null;
  name: string | null;
  description: string | null;
  /** The owner said there is none. */
  noReceipt: number;
  paymentId: string | null;
}

interface PackFile {
  id: string;
  contentType: ContentType;
  addedAt: string;
  expenseId: string;
}

export interface PackRent {
  propertyId: string;
  receivedOn: string;
  cents: number;
  tenants: string;
  what: string;
  note: string | null;
}

/** A year of one cluster, with where each receipt is in the pack. */
export interface TaxPack {
  clusterName: string;
  madeOn: string;
  sheet: TaxWorksheet;
  expenses: PackExpense[];
  rent: PackRent[];
  /** What the owner calls a rental. */
  nameOf: (propertyId: string | null) => string;
  /** By expense. The parts of one payment have the same ones. */
  receipts: ReadonlyMap<string, string[]>;
}

interface PropertyRow {
  id: string;
  name: string;
}

const SHARED_NAME = 'Shared by all';

/** Such as "Line 14 Repairs". */
export function lineName(category: CategoryId, separator = ' '): string {
  const { scheduleELine, label } = CATEGORIES[category];
  return scheduleELine === null ? label : `Line ${scheduleELine}${separator}${label}`;
}

const TENANTS = `(SELECT group_concat(value ->> '$.name', '; ') FROM json_each(l.tenants_json))`;

async function loadYear({ db }: AccountContext, clusterId: string, year: number) {
  const inYear = String(year);
  const [clusters, properties, expenses, files, rent] = await db.batch([
    db.prepare('SELECT name FROM clusters WHERE id = ?').bind(clusterId),
    db
      .prepare('SELECT id, COALESCE(nickname, street) AS name FROM properties WHERE cluster_id = ?')
      .bind(clusterId),
    db
      .prepare(
        `SELECT e.id, e.property_id AS propertyId, e.spent_on AS spentOn, e.amount_cents AS cents, e.category,
                e.vendor, n.name, e.description, e.no_receipt AS noReceipt, e.payment_id AS paymentId
         FROM expenses e LEFT JOIN expense_names n ON n.id = e.name_id
         WHERE e.cluster_id = ? AND substr(e.spent_on, 1, 4) = ? ORDER BY e.spent_on, e.rowid`,
      )
      .bind(clusterId, inYear),
    db
      .prepare(
        `SELECT f.id, f.content_type AS contentType, f.created_at AS addedAt, f.expense_id AS expenseId
         FROM files f JOIN expenses e ON e.id = f.expense_id
         WHERE f.cluster_id = ? AND substr(e.spent_on, 1, 4) = ? ORDER BY e.spent_on, f.created_at, f.rowid`,
      )
      .bind(clusterId, inYear),
    // The same money as rentReceived in operations/rent.ts, one row each.
    db
      .prepare(
        `SELECT l.property_id AS propertyId, r.happened_on AS receivedOn, r.amount_cents AS cents,
                ${TENANTS} AS tenants, 'Rent' AS what, r.note
         FROM rent_entries r JOIN leases l ON l.id = r.lease_id
         WHERE r.cluster_id = ?1 AND r.kind = 'payment' AND substr(r.happened_on, 1, 4) = ?2
         UNION ALL
         SELECT l.property_id, l.deposit_settled_on, kept.value ->> '$.cents', ${TENANTS}, 'Kept from the deposit',
                kept.value ->> '$.what'
         FROM leases l, json_each(l.deductions_json) AS kept
         WHERE l.cluster_id = ?1 AND substr(l.deposit_settled_on, 1, 4) = ?2
         ORDER BY receivedOn`,
      )
      .bind(clusterId, inYear),
  ]);
  return {
    clusterName: ((clusters?.results ?? []) as { name: string }[])[0]?.name ?? '',
    properties: (properties?.results ?? []) as PropertyRow[],
    expenses: (expenses?.results ?? []) as PackExpense[],
    files: (files?.results ?? []) as PackFile[],
    rent: (rent?.results ?? []) as PackRent[],
  };
}

const paymentOf = ({ id, paymentId }: PackExpense): string => paymentId ?? id;

/** Gives every receipt a place, such as "Receipts/Creek house/Line 14 Repairs/2026-06-15 Home Depot 45.10.jpg". */
function placeReceipts(
  files: PackFile[],
  expenses: PackExpense[],
  nameOf: (propertyId: string | null) => string,
): { stored: ExportedFile[]; receipts: Map<string, string[]> } {
  const byId = new Map(expenses.map((expense) => [expense.id, expense]));
  const payments = Map.groupBy(expenses, paymentOf);
  const unique = uniqueNames();
  const placed = files.flatMap(({ expenseId, ...file }) => {
    const expense = byId.get(expenseId);
    if (!expense) return [];
    const parts = payments.get(paymentOf(expense)) ?? [expense];
    const paid = fromCents(parts.reduce((sum, { cents }) => sum + cents, 0));
    const folders = ['Receipts', safeName(nameOf(expense.propertyId)), safeName(lineName(expense.category))];
    const base = safeName([expense.spentOn, expense.vendor, paid].filter(Boolean).join(' '));
    const path = unique([...folders, base].join('/'), `.${FILE_TYPES[file.contentType]}`);
    return [{ payment: paymentOf(expense), stored: { ...file, path } }];
  });
  const byPayment = Map.groupBy(placed, ({ payment }) => payment);
  return {
    stored: placed.map(({ stored }) => stored),
    receipts: new Map(
      expenses.map((expense) => [
        expense.id,
        (byPayment.get(paymentOf(expense)) ?? []).map(({ stored }) => stored.path),
      ]),
    ),
  };
}

/** Throws when the person can't see this cluster. */
export async function gatherTaxPack(
  ctx: AccountContext,
  clusterId: string,
  year: number,
): Promise<{ pack: TaxPack; files: ExportedFile[] }> {
  const sheet = (await execute(ctx, 'get_tax_worksheet', { clusterId, year })) as TaxWorksheet;
  const { clusterName, properties, expenses, files, rent } = await loadYear(ctx, clusterId, year);
  const names = new Map(properties.map(({ id, name }) => [id, name]));
  const nameOf = (propertyId: string | null) => names.get(propertyId ?? '') ?? SHARED_NAME;
  const { stored, receipts } = placeReceipts(files, expenses, nameOf);
  const madeOn = ctx.now.toISOString().slice(0, 10);
  return { pack: { clusterName, madeOn, sheet, expenses, rent, nameOf, receipts }, files: stored };
}
