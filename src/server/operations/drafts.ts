import { z } from 'zod';
import { isSameAddress } from '../../shared/address.ts';
import { fromCents, toCents } from '../../shared/money.ts';
import type { DraftExpense, DraftList, DraftProperty } from '../../shared/records.ts';
import { hasRoomForProperties, propertyLimitReached, propertyUsage } from '../accounts.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { tieNames } from './expense-names.ts';
import { expenseColumns, expenseFields } from './expenses.ts';
import { id, line } from './fields.ts';
import { propertyColumns, propertyFields } from './properties.ts';
import { countOf, insertMany } from './sql.ts';
import { unitRows } from './units.ts';

const MOST_WAITING = 1000;
const MOST_PROPERTIES = 50;
const MOST_EXPENSES = 200;

const draftedProperty = z.strictObject({
  name: line(100).describe('What you call it here, such as "Maple", so expenses can point to it'),
  ...propertyFields,
});

const draftedExpense = z.strictObject({
  source: line(300).describe(
    'Where it came from, different for each expense, such as "Expenses 2026.xlsx, row 14". The person sees it',
  ),
  property: line(100)
    .nullable()
    .optional()
    .describe('The name of a property you drafted, or the id of one in ypuf. Leave out for a shared cost'),
  ...expenseFields,
});

type DraftedProperty = Omit<z.infer<typeof draftedProperty>, 'name'>;
type DraftedExpense = Omit<z.infer<typeof draftedExpense>, 'source' | 'property'>;

interface DraftRow {
  id: string;
  kind: 'property' | 'expense';
  source: string;
  property: string | null;
  recordJson: string;
  agent: string | null;
}

interface KnownProperty {
  id: string;
  street: string;
  zip: string;
}

async function loadDrafts(ctx: ClusterContext): Promise<{ rows: DraftRow[]; known: KnownProperty[] }> {
  const [drafts, properties] = await ctx.db.batch([
    ctx.db
      .prepare(
        `SELECT id, kind, source, property, record_json AS recordJson, agent_name AS agent
         FROM drafts WHERE cluster_id = ? ORDER BY rowid`,
      )
      .bind(ctx.clusterId),
    ctx.db.prepare('SELECT id, street, zip FROM properties WHERE cluster_id = ?').bind(ctx.clusterId),
  ]);
  return {
    rows: (drafts?.results ?? []) as DraftRow[],
    known: (properties?.results ?? []) as KnownProperty[],
  };
}

type FoundExpense = Omit<DraftExpense, 'duplicateOf'>;

/** Works out which property each draft is, or is for. */
function resolve(rows: DraftRow[], known: KnownProperty[]) {
  const properties = rows
    .filter(({ kind }) => kind === 'property')
    .map(({ id: draftId, source, recordJson, agent }): DraftProperty => {
      const record: DraftedProperty = JSON.parse(recordJson);
      const propertyId = known.find((property) => isSameAddress(property, record))?.id ?? null;
      return { ...(record as DraftProperty), id: draftId, name: source, agent, propertyId };
    });
  const byName = new Map(properties.map((property) => [property.name, property]));
  const knownIds = new Set(known.map((property) => property.id));
  const expenses = rows
    .filter(({ kind }) => kind === 'expense')
    .map(({ id: draftId, source, property, recordJson, agent }): FoundExpense => {
      const record: DraftedExpense = JSON.parse(recordJson);
      const drafted = property === null ? undefined : byName.get(property);
      const isInYpuf = property !== null && knownIds.has(property);
      return {
        ...(record as FoundExpense),
        id: draftId,
        source,
        agent,
        property,
        propertyId: isInYpuf ? property : (drafted?.propertyId ?? null),
        propertyDraftId: drafted?.id ?? null,
      };
    });
  return { properties, expenses };
}

interface BookedExpense {
  propertyId: string | null;
  spentOn: string;
  cents: number;
  vendor: string | null;
}

async function expensesOnTheSameDays(ctx: ClusterContext, days: string[]): Promise<BookedExpense[]> {
  const { results } = await ctx.db
    .prepare(
      `SELECT property_id AS propertyId, spent_on AS spentOn, amount_cents AS cents, vendor
       FROM expenses WHERE cluster_id = ? AND spent_on IN (SELECT value FROM json_each(?))`,
    )
    .bind(ctx.clusterId, JSON.stringify([...new Set(days)]))
    .all<BookedExpense>();
  return results;
}

/** Stores write their names in many ways, so only the property, the day, and the amount have to match. */
function markDuplicates(expenses: FoundExpense[], booked: BookedExpense[]): DraftExpense[] {
  const seen = new Map<string, DraftExpense['duplicateOf']>();
  for (const { propertyId, spentOn, cents, vendor } of booked) {
    seen.set([propertyId, spentOn, fromCents(cents)].join(), { vendor, source: null });
  }
  return expenses.map((expense) => {
    const { spentOn, source, vendor = null } = expense;
    const place = expense.propertyId ?? expense.propertyDraftId ?? expense.property;
    const key = [place, spentOn, fromCents(toCents(expense.amount))].join();
    const duplicateOf = seen.get(key) ?? null;
    if (!duplicateOf) seen.set(key, { vendor, source });
    return { ...expense, duplicateOf };
  });
}

function repeated(names: string[]): string | undefined {
  return names.find((name, i) => names.indexOf(name) !== i);
}

function refuseRepeats(properties: { name: string }[], expenses: { source: string }[]): void {
  const twice =
    repeated(properties.map(({ name }) => name)) ?? repeated(expenses.map(({ source }) => source));
  if (twice) throw new AppError('invalid_input', `"${twice}" is there twice. Give each record its own.`);
}

/** Two names for one house would put it on the street twice. */
function refuseTwoNamesForOneHouse(properties: DraftProperty[]): void {
  for (const [i, one] of properties.entries()) {
    const other = properties.slice(i + 1).find((property) => isSameAddress(property, one));
    if (other) {
      throw new AppError(
        'invalid_input',
        `"${one.name}" and "${other.name}" are the same address. Use one name.`,
      );
    }
  }
}

function refuseUnknownProperties(expenses: FoundExpense[]): void {
  const unknown = expenses.filter(
    ({ property, propertyId, propertyDraftId }) => property !== null && !propertyId && !propertyDraftId,
  );
  if (unknown.length === 0) return;
  const names = [...new Set(unknown.map(({ property }) => `"${property}"`))].join(', ');
  throw new AppError(
    'invalid_input',
    `No property is called ${names}. Draft the property too, or use an id from list_properties.`,
  );
}

const changedMeanwhile = () =>
  new AppError('conflict', 'These records changed while you were looking. Check them again.');

interface Decision {
  properties: number;
  expenses: number;
  dropped: number;
  drafts: DraftRow[];
}

/** Null when the only thing decided was a property that is already in ypuf. */
function describeDecision({ properties, expenses, dropped, drafts }: Decision): string | null {
  const agents = [...new Set(drafts.flatMap(({ agent }) => agent ?? []))].join(' and ');
  const by = agents ? ` drafted by ${agents}` : '';
  const added = [
    properties > 0 && countOf(properties, 'property', 'properties'),
    expenses > 0 && countOf(expenses, 'expense'),
  ].filter((words) => words !== false);
  if (added.length > 0) return `Add ${added.join(' and ')}${by}`;
  return dropped > 0 ? `Discard ${countOf(dropped, 'record')}${by}` : null;
}

export const draftOperations = [
  clusterChange({
    name: 'draft_records',
    description: `Bring in properties and expenses from the owner's spreadsheets, email, and folders. Nothing counts until a person checks it on the website. A property already in ypuf is matched by its address and keeps its own details. Send up to ${MOST_PROPERTIES} properties and ${MOST_EXPENSES} expenses at a time, as many times as you need. Sending the same name or source again replaces that draft, so it is safe to retry or correct. Only draft what the records say: leave out what you would have to guess. When you are done, give the person the reviewAt link.`,
    input: z.strictObject({
      clusterId: id,
      properties: z.array(draftedProperty).max(MOST_PROPERTIES).default([]),
      expenses: z.array(draftedExpense).max(MOST_EXPENSES).default([]),
    }),
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'write',
    async change(ctx, { properties, expenses }) {
      if (properties.length + expenses.length === 0) {
        throw new AppError('invalid_input', 'Send at least one property or expense.');
      }
      refuseRepeats(properties, expenses);
      const draft = (kind: DraftRow['kind'], source: string, property: string | null, record: unknown) => ({
        id: crypto.randomUUID(),
        kind,
        source,
        property,
        recordJson: JSON.stringify(record),
        agent: ctx.actor.agentName,
      });
      const added: DraftRow[] = [
        ...properties.map(({ name, ...record }) => draft('property', name, null, record)),
        ...expenses.map(({ source, property, ...record }) =>
          draft('expense', source, property ?? null, record),
        ),
      ];
      const { rows, known } = await loadDrafts(ctx);
      const isReplaced = (row: DraftRow) =>
        added.some(({ kind, source }) => kind === row.kind && source === row.source);
      const waiting = [...rows.filter((row) => !isReplaced(row)), ...added];
      if (waiting.length > MOST_WAITING) {
        throw new AppError(
          'limit_reached',
          `Only ${MOST_WAITING} records can wait at a time. Ask the person to check the ones that are waiting first.`,
        );
      }
      const resolved = resolve(waiting, known);
      refuseTwoNamesForOneHouse(resolved.properties);
      const isNew = new Set(added.map((row) => row.id));
      refuseUnknownProperties(resolved.expenses.filter((expense) => isNew.has(expense.id)));

      const createdAt = ctx.now.toISOString();
      const values = added.map((row) => ({
        id: row.id,
        cluster_id: ctx.clusterId,
        kind: row.kind,
        source: row.source,
        property: row.property,
        record_json: row.recordJson,
        agent_name: row.agent,
        created_at: createdAt,
      }));
      const replaceOlder = `true ON CONFLICT (cluster_id, kind, source) DO UPDATE SET
        id = excluded.id, property = excluded.property, record_json = excluded.record_json,
        agent_name = excluded.agent_name, created_at = excluded.created_at`;
      return {
        statements: [insertMany(ctx.db, 'drafts', values, replaceOlder)],
        refused: notFound('cluster'),
        summary: null,
        targetId: ctx.clusterId,
        result: {
          waiting: { properties: resolved.properties.length, expenses: resolved.expenses.length },
          reviewAt: new URL(`/drafts/${ctx.clusterId}`, ctx.settings.appUrl).toString(),
          message: 'Nothing counts yet. A person has to check these at the reviewAt link.',
        },
      };
    },
  }),

  clusterRead({
    name: 'list_drafts',
    description:
      'List drafted records that wait for a person, with the ones that look like something already there.',
    input: z.strictObject({ clusterId: id }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx): Promise<DraftList> {
      const [{ rows, known }, { limit, used }] = await Promise.all([loadDrafts(ctx), propertyUsage(ctx)]);
      const { properties, expenses } = resolve(rows, known);
      const booked = await expensesOnTheSameDays(
        ctx,
        expenses.map(({ spentOn }) => spentOn),
      );
      return {
        properties,
        expenses: markDuplicates(expenses, booked),
        room: limit === null ? null : Math.max(0, limit - used),
      };
    },
  }),

  clusterChange({
    name: 'decide_drafts',
    description: 'Add drafted records to the books, and throw away the others.',
    input: z.strictObject({
      clusterId: id,
      add: z.array(id).max(MOST_WAITING),
      drop: z.array(id).max(MOST_WAITING).default([]),
    }),
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'person',
    async change(ctx, { add, drop }) {
      const wanted = new Set([...add, ...drop]);
      if (wanted.size === 0) throw new AppError('invalid_input', 'Choose at least one record.');
      const { rows, known } = await loadDrafts(ctx);
      const decided = rows.filter((row) => wanted.has(row.id));
      if (decided.length !== wanted.size) throw changedMeanwhile();

      const isAdded = new Set(add);
      const resolved = resolve(rows, known);
      const taken = resolved.properties.filter((property) => isAdded.has(property.id));
      const newProperties = taken.filter((property) => property.propertyId === null);
      const newExpenses = resolved.expenses.filter((expense) => isAdded.has(expense.id));

      const { limit, used } = await propertyUsage(ctx);
      if (limit !== null && newProperties.length > 0 && used + newProperties.length > limit) {
        const room = Math.max(0, limit - used);
        throw propertyLimitReached(
          ctx,
          `This account has room for ${countOf(room, 'more property', 'more properties')}.`,
        );
      }

      const { userId } = ctx.actor;
      const now = ctx.now.toISOString();
      const stamps = { created_at: now, updated_at: now };
      const propertyRows = newProperties.map((property) => ({
        id: property.id,
        cluster_id: ctx.clusterId,
        account_id: userId,
        ...propertyColumns(property as DraftedProperty),
        ...stamps,
      }));
      const expenseRows = newExpenses.map((expense) => ({
        id: expense.id,
        cluster_id: ctx.clusterId,
        ...expenseColumns({
          ...(expense as DraftedExpense),
          propertyId: placeOf(expense, isAdded),
          noReceipt: expense.noReceipt ?? false,
        }),
        created_by: userId,
        ...stamps,
      }));
      const newUnitRows = newProperties.flatMap((property) =>
        unitRows({ clusterId: ctx.clusterId, propertyId: property.id }, property.units ?? []),
      );
      const names = taken.map((property) => ({
        name: property.name,
        id: property.propertyId ?? property.id,
      }));
      const ids = JSON.stringify([...wanted]);
      const stillThere = "EXISTS (SELECT 1 FROM drafts WHERE drafts.id = value ->> '$.id' AND is_taken = 1)";
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE drafts SET is_taken = 1
               WHERE cluster_id = ?1 AND id IN (SELECT value FROM json_each(?2))
                 AND json_array_length(?2) = (
                   SELECT count(*) FROM drafts WHERE cluster_id = ?1 AND id IN (SELECT value FROM json_each(?2))
                 )
                 AND (?3 = 0 OR ${hasRoomForProperties('?4', '?3', '?5')})`,
            )
            .bind(ctx.clusterId, ids, newProperties.length, userId, ctx.settings.propertyLimit),
          ...(propertyRows.length > 0 ? [insertMany(ctx.db, 'properties', propertyRows, stillThere)] : []),
          ...(newUnitRows.length > 0
            ? [
                insertMany(
                  ctx.db,
                  'units',
                  newUnitRows,
                  "EXISTS (SELECT 1 FROM drafts WHERE drafts.id = value ->> '$.property_id' AND is_taken = 1)",
                ),
              ]
            : []),
          ...(expenseRows.length > 0 ? [insertMany(ctx.db, 'expenses', expenseRows, stillThere)] : []),
          ...tieNames(
            ctx,
            newExpenses.flatMap(({ id: expenseId, name, category }) =>
              name ? [{ expenseId, name, category }] : [],
            ),
          ),
          ctx.db
            .prepare(
              `UPDATE drafts SET property = named.value ->> '$.id' FROM json_each(?2) AS named
               WHERE drafts.cluster_id = ?1 AND drafts.kind = 'expense'
                 AND drafts.property = named.value ->> '$.name'
                 AND EXISTS (SELECT 1 FROM drafts AS claimed WHERE claimed.cluster_id = ?1 AND claimed.is_taken = 1)`,
            )
            .bind(ctx.clusterId, JSON.stringify(names)),
          ctx.db.prepare('DELETE FROM drafts WHERE cluster_id = ? AND is_taken = 1').bind(ctx.clusterId),
        ],
        refused: changedMeanwhile(),
        summary: describeDecision({
          properties: newProperties.length,
          expenses: newExpenses.length,
          dropped: wanted.size - isAdded.size,
          drafts: decided,
        }),
        targetId: ctx.clusterId,
        result: { properties: newProperties.length, expenses: newExpenses.length },
      };
    },
  }),
];

/** The property an expense goes to. A drafted property keeps its id when it is added. */
function placeOf(expense: FoundExpense, isAdded: Set<string>): string | null {
  const { property, propertyId, propertyDraftId, source } = expense;
  if (property === null) return null;
  if (propertyId) return propertyId;
  if (propertyDraftId && isAdded.has(propertyDraftId)) return propertyDraftId;
  throw new AppError(
    'invalid_input',
    `"${source}" is for ${property}, which isn’t being added. Add the property too, or leave this out.`,
  );
}
