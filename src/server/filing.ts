import { CATEGORIES, type CategoryId } from '../shared/categories.ts';
import { daysAfter, MS_PER_DAY, MS_PER_HOUR } from '../shared/dates.ts';
import { type FiledBefore, fitsHabit } from '../shared/habits.ts';
import { dollars, fromCents, toCents } from '../shared/money.ts';
import type { ReceiptRead } from '../shared/receipt-reading.ts';
import { type AccountContext, type ClusterContext, YPUF_NAME } from './context.ts';
import { AppError } from './errors.ts';
import type { Change } from './operation.ts';
import { FILE_RECEIPT } from './operations/habits.ts';
import { readInBackground } from './operations/receipt-reading.ts';
import { insertValues } from './operations/sql.ts';
import { applyChange } from './run.ts';

type Base = Omit<AccountContext, 'actor'>;

const MOST_PER_RUN = 20;
/** After that, one that couldn't be read is up to the owner. */
const DAYS_TO_TRY = 2;
/** Until then, somebody may be typing it in. */
const HOURS_TO_LEAVE_ALONE = 1;
/** The same amount at the same store this close together is likely the same thing, typed in already. */
const TWIN_DAYS = 7;
/** A bill comes before it's due, and its receipt may come long after. */
const BILL_DAYS = 45;

interface NewReceipt {
  fileId: string;
  name: string;
  clusterId: string;
  /** Whoever added it. Their yes to receipt reading counts, and their name is on the expense. */
  userId: string;
}

interface Habit {
  store: string;
  category: CategoryId;
  nameId: string | null;
  name: string | null;
  propertyId: string;
  largestCents: number;
  homesJson: string;
}

/** Puts receipts in the books when the owner said yes to that store. Runs every hour. Any doubt leaves one in the mailbox. */
export async function fileReceipts(base: Base): Promise<void> {
  if (!base.readReceipt) return;
  const { results } = await base.db
    .prepare(
      `SELECT f.id AS fileId, f.name, f.cluster_id AS clusterId, f.account_id AS userId
       FROM files f JOIN memberships m ON m.cluster_id = f.cluster_id AND m.user_id = f.account_id
       JOIN receipt_reading r ON r.user_id = f.account_id AND r.is_on = 1
       WHERE f.kind = 'receipt' AND f.expense_id IS NULL AND f.property_id IS NULL AND f.repair_id IS NULL
         AND f.created_at > ?1 AND f.created_at <= ?2 AND m.role IN ('manager', 'admin')
         AND NOT EXISTS (SELECT 1 FROM seen_receipts WHERE file_id = f.id)
         AND EXISTS (SELECT 1 FROM habits h WHERE h.cluster_id = f.cluster_id AND h.store IS NOT NULL AND h.is_on = 1)
       ORDER BY random() LIMIT ${MOST_PER_RUN}`,
    )
    .bind(
      new Date(base.now.getTime() - DAYS_TO_TRY * MS_PER_DAY).toISOString(),
      new Date(base.now.getTime() - HOURS_TO_LEAVE_ALONE * MS_PER_HOUR).toISOString(),
    )
    .all<NewReceipt>();
  const failures: unknown[] = [];
  for (const receipt of results) {
    try {
      await fileOne(base, receipt);
    } catch (error) {
      // It can't be read right now, or not this month. The owner still finds it in the mailbox.
      if (!(error instanceof AppError)) failures.push(error);
    }
  }
  if (failures.length > 0) throw new AggregateError(failures, 'Some receipts were not filed');
}

async function fileOne(base: Base, receipt: NewReceipt): Promise<void> {
  const { clusterId, userId, fileId } = receipt;
  const actor = { userId, agentName: YPUF_NAME, canWrite: true };
  const ctx: ClusterContext = { ...base, actor, clusterId, role: 'manager' };
  const read = await readInBackground(ctx, fileId);
  const habit = await habitFor(ctx, read);
  if (habit && fitsHabit(read, asBefore(habit)) && !(await mayBeInTheBooks(ctx, read, habit))) {
    await applyChange(ctx, FILE_RECEIPT, filing(ctx, receipt, read, habit), clusterId);
  } else {
    await seen(ctx, fileId).run();
  }
}

/** Written once it's decided, so that a receipt gets another try when something broke before that. */
const seen = ({ db, now }: ClusterContext, fileId: string): D1PreparedStatement =>
  db
    .prepare('INSERT INTO seen_receipts (file_id, seen_at) VALUES (?, ?) ON CONFLICT DO NOTHING')
    .bind(fileId, now.toISOString());

const asBefore = ({ largestCents, homesJson, ...habit }: Habit): FiledBefore => ({
  ...habit,
  largest: fromCents(largestCents),
  homes: JSON.parse(homesJson),
});

const habitFor = ({ db, clusterId }: ClusterContext, { vendor }: ReceiptRead): Promise<Habit | null> =>
  db
    .prepare(
      `SELECT h.store, h.category, h.name_id AS nameId, n.name, h.property_id AS propertyId,
              (SELECT max(amount_cents) FROM expenses
               WHERE cluster_id = h.cluster_id AND lower(trim(vendor)) = lower(h.store)) AS largestCents,
              (SELECT json_group_array(json_object('id', id, 'street', street, 'city', city, 'zip', zip))
               FROM properties WHERE cluster_id = h.cluster_id) AS homesJson
       FROM habits h LEFT JOIN expense_names n ON n.id = h.name_id
       WHERE h.cluster_id = ? AND h.is_on = 1 AND h.about = 'store ' || lower(trim(?))`,
    )
    .bind(clusterId, vendor ?? '')
    .first<Habit>();

/** Something like it was typed in and may wait for this very receipt. Or it's for a bill that is still open. */
async function mayBeInTheBooks(
  { db, clusterId }: ClusterContext,
  { amount, spentOn }: ReceiptRead,
  { store }: Habit,
): Promise<boolean> {
  const cents = toCents(amount ?? '0');
  const day = spentOn ?? '';
  const twin = await db
    .prepare(
      `SELECT 1 FROM expenses WHERE cluster_id = ?1 AND amount_cents = ?2 AND spent_on BETWEEN ?3 AND ?4
       UNION ALL
       SELECT 1 FROM bills WHERE cluster_id = ?1 AND expense_id IS NULL AND due_on BETWEEN ?5 AND ?6
         AND (amount_cents = ?2 OR lower(trim(COALESCE(vendor, title))) = lower(?7))
       LIMIT 1`,
    )
    .bind(
      clusterId,
      cents,
      daysAfter(day, -TWIN_DAYS),
      daysAfter(day, TWIN_DAYS),
      daysAfter(day, -BILL_DAYS),
      daysAfter(day, BILL_DAYS),
      store,
    )
    .first();
  return twin !== null;
}

/** The expense and its receipt in one go, and one line in the log. */
function filing(
  ctx: ClusterContext,
  { fileId }: NewReceipt,
  read: ReceiptRead,
  { store, category, nameId, name, propertyId }: Habit,
): Change<{ expenseId: string }> {
  const expenseId = crypto.randomUUID();
  const now = ctx.now.toISOString();
  const row = insertValues({
    id: expenseId,
    cluster_id: ctx.clusterId,
    property_id: propertyId,
    spent_on: read.spentOn,
    vendor: store,
    category,
    name_id: nameId,
    description: read.description,
    amount_cents: toCents(read.amount ?? '0'),
    created_by: ctx.actor.userId,
    created_at: now,
    updated_at: now,
  });
  return {
    statements: [
      ctx.db
        .prepare(
          `INSERT INTO expenses (${row.columns}) SELECT ${row.placeholders}
           WHERE EXISTS (SELECT 1 FROM files WHERE id = ? AND kind = 'receipt' AND expense_id IS NULL
                           AND property_id IS NULL AND repair_id IS NULL)`,
        )
        .bind(...row.values, fileId),
      ctx.db
        .prepare(
          `UPDATE files SET expense_id = ?1
           WHERE id = ?2 AND cluster_id = ?3 AND EXISTS (SELECT 1 FROM expenses WHERE id = ?1)`,
        )
        .bind(expenseId, fileId, ctx.clusterId),
      seen(ctx, fileId),
    ],
    refused: new AppError('conflict', 'Somebody filed it already.'),
    summary: `File receipt from ${store}, ${dollars(read.amount ?? '0')}, ${name ?? CATEGORIES[category].label}`,
    targetId: expenseId,
    result: { expenseId },
  };
}
