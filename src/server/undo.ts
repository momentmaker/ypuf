import type { Row } from './operations/sql.ts';
import { TABLES, type TableName } from './restore/tables.ts';

export type NotedTable = Exclude<TableName, 'activity_log'>;

/** The tables with triggers in migrations/0028_undo.sql. */
export const NOTED_TABLES = (Object.keys(TABLES) as TableName[]).filter(
  (table): table is NotedTable => table !== 'activity_log',
);

/** What tells two rows of a table apart. */
const KEYS: Partial<Record<NotedTable, string[]>> = {
  property_owners: ['property_id', 'owner_id'],
  property_tax_years: ['property_id', 'year'],
  condition_notes: ['lease_id', 'moment', 'room'],
  tax_settings: ['property_id'],
  usual_answers: ['cluster_id', 'paper'],
  listing_photos: ['listing_id', 'file_id'],
  yard_signs: ['property_id'],
  house_rules: ['cluster_id'],
  house_rule_vendors: ['cluster_id', 'vendor_id'],
};
export const keyColumns = (table: NotedTable): string[] => KEYS[table] ?? ['id'];

const keyOf = (table: NotedTable, row: Row): string =>
  JSON.stringify(keyColumns(table).map((column) => row[column]));

export interface NotedRow {
  table: NotedTable;
  /** Null when the change added the row. */
  before: Row | null;
  /** Null when the change deleted it. */
  after: Row | null;
}

export interface NotedChange {
  id: string;
  /** In the order they happened. */
  rows: NotedRow[];
}

/** Everything in a cluster now, by table. */
export type Records = ReadonlyMap<NotedTable, readonly Row[]>;

/**
 * changed: somebody changed it since. in_use: something else hangs on it by now. place_taken: something else has its
 * name, or whatever else only one may have. files_gone: deleted files are.
 */
export type WhyKept = 'changed' | 'in_use' | 'place_taken' | 'files_gone';

export interface UndoPlan {
  undone: string[];
  kept: { id: string; why: WhyKept }[];
  remove: { table: NotedTable; row: Row }[];
  put: { table: NotedTable; row: Row }[];
}

/** Changing these isn't anybody's work. */
const DOES_NOT_COUNT = ['updated_at', 'read_json'];

function isSame(one: Row | undefined, other: Row | null): boolean {
  if (!one || !other) return !one && !other;
  return Object.keys(other).every(
    (column) => DOES_NOT_COUNT.includes(column) || one[column] === other[column],
  );
}

type State = Map<NotedTable, Map<string, Row>>;

const isThere = (state: State, table: TableName, id: Row[string] | undefined): boolean =>
  state.get(table as NotedTable)?.has(JSON.stringify([id])) ?? false;

/** Whether a row that is gone from `state` still has something hanging on it. */
function isMissed(state: State, { table, before, after }: Step): boolean {
  const id = after?.id;
  if (before !== null || id === undefined) return false;
  return NOTED_TABLES.some((other) => {
    const { partOf = {}, pointsTo = {} } = TABLES[other];
    const columns = Object.entries({ ...partOf, ...pointsTo }).flatMap(([column, to]) =>
      to === table ? [column] : [],
    );
    if (columns.length === 0) return false;
    return [...(state.get(other)?.values() ?? [])].some((row) =>
      columns.some((column) => row[column] === id),
    );
  });
}

/** Whether a row is back in `state` without what it belongs to. */
function isOrphan(state: State, { table, before }: Step): boolean {
  return Object.entries(TABLES[table].partOf ?? {}).some(
    ([column, to]) => before?.[column] != null && !isThere(state, to, before[column]),
  );
}

/** What no two rows of a table may have in common, besides their keys. Empty cells don't count. */
export const UNIQUE: Partial<Record<NotedTable, string[][]>> = {
  units: [['property_id', 'name']],
  expense_names: [['cluster_id', 'name']],
  bills: [['previous_id']],
  stickers: [['token']],
  leases: [['renews_id']],
  bank_lines: [['cluster_id', 'posted_on', 'amount_cents', 'description', 'occurrence']],
  protests: [['property_id', 'tax_year']],
  drafts: [['cluster_id', 'kind', 'source']],
  habits: [['cluster_id', 'about']],
  signers: [['token_hash'], ['reminder_hash']],
  yard_signs: [['code']],
  applicants: [['token_hash']],
};

/** The names of expenses are the same however they are capitalized. */
const plain = (value: Row[string] | undefined) => (typeof value === 'string' ? value.toLowerCase() : value);

function isPlaceTaken(state: State, { table, key, before }: Step): boolean {
  if (!before) return false;
  return (UNIQUE[table] ?? []).some((columns) => {
    if (columns.some((column) => before[column] === null)) return false;
    return [...(state.get(table) ?? [])].some(
      ([other, row]) =>
        other !== key && columns.every((column) => plain(row[column]) === plain(before[column])),
    );
  });
}

/** Only bills keep a link to something that may be gone: the bill before. */
const MAY_DANGLE = 'previous_id';

/** Drops links to what is gone by now, the way the database does when it goes. */
function withoutDeadLinks(state: State, table: NotedTable, row: Row): Row {
  const dead = Object.entries(TABLES[table].pointsTo ?? {}).filter(
    ([column, to]) => column !== MAY_DANGLE && row[column] != null && !isThere(state, to, row[column]),
  );
  return dead.length === 0 ? row : { ...row, ...Object.fromEntries(dead.map(([column]) => [column, null])) };
}

interface Step {
  table: NotedTable;
  key: string;
  before: Row | null;
  after: Row | null;
}

/** A row that a change touched twice counts once, from the first to the last. */
function stepsOf({ rows }: NotedChange): Step[] {
  const steps = new Map<string, Step>();
  for (const { table, before, after } of rows) {
    const row = before ?? after;
    if (!row) continue;
    const key = keyOf(table, row);
    const known = steps.get(`${table} ${key}`);
    steps.set(`${table} ${key}`, { table, key, before: known ? known.before : before, after });
  }
  return [...steps.values()].filter(({ before, after }) => before !== null || after !== null);
}

function take(state: State, { table, key }: Step, row: Row | null): void {
  const rows = state.get(table) ?? new Map<string, Row>();
  if (row) rows.set(key, row);
  else rows.delete(key);
  state.set(table, rows);
}

/** Why a change has to stay, or null after taking it back in `state`. */
function takeBack(state: State, change: NotedChange): WhyKept | null {
  const steps = stepsOf(change);
  const isNow = ({ table, key }: Step) => state.get(table)?.get(key);
  if (steps.some(({ table, before, after }) => table === 'files' && before !== null && after === null)) {
    return 'files_gone';
  }
  if (steps.some((step) => !isSame(isNow(step), step.after))) return 'changed';
  const now = steps.map((step) => isNow(step) ?? null);
  // A note from before the table got another column doesn't know what was in it, so that stays the way it is by then.
  for (const [i, step] of steps.entries()) take(state, step, step.before && { ...now[i], ...step.before });
  const isInUse = steps.some((step) => isMissed(state, step) || isOrphan(state, step));
  if (!isInUse && !steps.some((step) => isPlaceTaken(state, step))) return null;
  for (const [i, step] of steps.entries()) take(state, step, now[i] ?? null);
  return isInUse ? 'in_use' : 'place_taken';
}

/**
 * Works out how to take changes back, newest first, so that what came later is out of the way of what came earlier. A
 * change goes back whole or not at all. Whatever somebody has touched or built on since stays.
 */
export function planUndo(newestFirst: NotedChange[], records: Records): UndoPlan {
  const state: State = new Map(
    [...records].map(([table, rows]) => [table, new Map(rows.map((row) => [keyOf(table, row), row]))]),
  );
  const start = new Map([...state].map(([table, rows]) => [table, new Map(rows)]));
  const plan: UndoPlan = { undone: [], kept: [], remove: [], put: [] };
  for (const change of newestFirst) {
    const why = takeBack(state, change);
    if (why) plan.kept.push({ id: change.id, why });
    else plan.undone.push(change.id);
  }
  for (const table of NOTED_TABLES) {
    const [was, is] = [start.get(table), state.get(table)];
    for (const [key, row] of was ?? []) if (!is?.has(key)) plan.remove.push({ table, row });
    for (const [key, row] of is ?? []) {
      if (was?.get(key) !== row) plan.put.push({ table, row: withoutDeadLinks(state, table, row) });
    }
  }
  return plan;
}
