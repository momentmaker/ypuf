import { z } from 'zod';
import type { BackupLook } from '../../shared/records.ts';
import { propertyLimitReached, propertyUsage } from '../accounts.ts';
import type { AccountContext } from '../context.ts';
import { AppError } from '../errors.ts';
import { CLUSTER_TABLES } from '../export.ts';
import { storageUsed } from '../files.ts';
import { id, line } from '../operations/fields.ts';
import type { Row } from '../operations/sql.ts';
import { newToken } from '../sticker.ts';
import { newCode } from '../yard-sign.ts';
import { type ClusterState, nameOf, type Records, settleIds } from './ids.ts';
import { TABLES, type TableName } from './tables.ts';

/** One cluster of a backup file, and whose backup it is. */
export const backupInput = z.strictObject({
  accountId: z.string().min(1).max(64),
  folder: z.string().max(500).nullable().default(null),
  cluster: z.looseObject({ id, name: line(100), created_at: z.iso.datetime().optional() }),
});

export type BackupInput = z.infer<typeof backupInput>;

/** Rentals point at these, and they belong to the whole cluster. */
const SHARED: ReadonlySet<TableName> = new Set(['owners', 'vendors', 'expense_names']);

/** Whatever a row points to comes before it. */
const IN_ORDER = CLUSTER_TABLES.filter((table): table is TableName => table in TABLES);

export interface Plan {
  /** Where it goes. Another id than in the backup when that one is somebody else's now. */
  clusterId: string;
  state: ClusterState;
  /** What goes back, except for files. Those wait for their bytes. */
  rows: Map<TableName, Row[]>;
  files: Row[];
  /** Lines of the bank statements that are still here, and lost the records they belong to. */
  bankLinks: Row[];
  rentals: BackupLook['rentals'];
  /** Stickers and yard signs that get a new code. */
  stickersToPrint: number;
  stopsMessages: boolean;
  problem: AppError | null;
}

function readTable(table: TableName, value: unknown): Row[] {
  const rows = z.array(TABLES[table].columns).safeParse(value ?? []);
  if (rows.success) return (rows.data as Row[]).map(TABLES[table].fillIn ?? ((row) => row));
  const [issue] = rows.error.issues;
  const [row, column] = issue?.path ?? [];
  const isNewer = issue?.code === 'unrecognized_keys';
  const where = [table, typeof row === 'number' && `row ${row + 1}`, column].filter(Boolean).join(', ');
  throw new AppError(
    'invalid_input',
    isNewer
      ? `This backup has something that this version of ypuf doesn’t know, so nothing was changed. It’s in ${where}.`
      : `Something in this backup isn’t right, so nothing was changed. It’s in ${where}.`,
  );
}

/** What is missing now and goes back. While the cluster is here, that's only what a missing rental had or needs. */
class Choice {
  readonly #records: Records;
  readonly #places: ReadonlyMap<string, string>;
  readonly #clusterId: string;
  readonly #isGone: boolean;
  readonly #rows = new Map<TableName, Row[]>();
  readonly #names = new Set<string>();

  constructor(
    records: Records,
    places: ReadonlyMap<string, string>,
    { clusterId, state }: Pick<Plan, 'clusterId' | 'state'>,
  ) {
    this.#records = records;
    this.#places = places;
    this.#clusterId = clusterId;
    this.#isGone = state === 'gone';
    if (state === 'not_yours') return;
    const own = IN_ORDER.filter((table) => !SHARED.has(table));
    for (const table of own) this.#choose(table, (row) => this.#comesAlong(table, row));
    const needed = new Set(own.flatMap((table) => this.#rowsOf(table).flatMap((row) => needs(table, row))));
    for (const table of SHARED) {
      this.#choose(table, (row) => this.#isGone || needed.has(nameOf(table, row.id ?? null)));
    }
  }

  #choose(table: TableName, isWanted: (row: Row) => boolean): void {
    const isMissing = (row: Row) => !('id' in row && this.#places.has(nameOf(table, row.id ?? null)));
    const rows = (this.#records.get(table) ?? []).filter((row) => isMissing(row) && isWanted(row));
    this.#rows.set(table, rows);
    for (const row of rows) this.#names.add(nameOf(table, row.id ?? null));
  }

  #comesAlong(table: TableName, row: Row): boolean {
    const parents = linksIn(row, TABLES[table].partOf).filter(({ target }) => !SHARED.has(target));
    const isWanted = this.#isGone || table === 'properties' || parents.length > 0;
    return isWanted && parents.every(({ target, id: parentId }) => this.isBack(target, parentId));
  }

  #rowsOf(table: TableName): Row[] {
    return this.#rows.get(table) ?? [];
  }

  isBack(table: TableName, rowId: Row[string]): boolean {
    return this.#names.has(nameOf(table, rowId));
  }

  /** The rows, with links to nowhere treated the way the database does when it deletes what they point to. */
  settled(table: TableName, instead: ReadonlyMap<Row[string], string>): Row[] {
    const { partOf, pointsTo } = TABLES[table];
    const isThere = ({ target, id: rowId }: Link) =>
      !instead.has(rowId) &&
      (this.isBack(target, rowId) || this.#places.get(nameOf(target, rowId)) === this.#clusterId);
    return this.#rowsOf(table)
      .filter((row) => !instead.has(row.id ?? null) && linksIn(row, partOf).every(isThere))
      .map((row) => {
        const links = linksIn(row, pointsTo).map((link) => [
          link.column,
          isThere(link) ? link.id : (instead.get(link.id) ?? null),
        ]);
        return { ...row, ...Object.fromEntries(links), cluster_id: this.#clusterId };
      });
  }
}

/** Decides what goes back. What is here now always wins, so nothing is ever changed or doubled. */
export async function planRestore(ctx: AccountContext, input: BackupInput): Promise<Plan> {
  const { db, actor } = ctx;
  const { clusterId, state, records, places } = await settleIds(ctx, {
    clusterId: input.cluster.id,
    records: new Map(IN_ORDER.map((table) => [table, readTable(table, input.cluster[table])])),
  });
  const members = await membersOf(db, clusterId);
  const choice = new Choice(records, places, { clusterId, state });
  const sameNames = await findSameNames(db, clusterId, choice.settled('expense_names', new Map()));
  const rows: Records = new Map(IN_ORDER.map((table) => [table, choice.settled(table, sameNames)]));

  const people = new Map(members.map((userId) => [userId, userId])).set(input.accountId, actor.userId);
  for (const [table, tableRows] of rows) {
    for (const column of TABLES[table].people ?? []) {
      for (const row of tableRows) row[column] = people.get(String(row[column])) ?? null;
    }
  }
  for (const row of rows.get('properties') ?? []) row.account_id = actor.userId;
  rows.set('habits', await withoutAnswered(db, clusterId, rows.get('habits') ?? []));

  const equipment = rows.get('equipment') ?? [];
  const signings = rows.get('signings') ?? [];
  const ownPapers = rows.get('own_papers') ?? [];
  const photos = rows.get('listing_photos') ?? [];
  // Nobody signed what was still out, so its PDF would look like a paper that counts.
  const unsigned = new Set(signings.map((signing) => signing.sent_file_id));
  for (const signing of signings) signing.sent_file_id = null;
  const files = filesToCome(
    (rows.get('files') ?? []).filter((file) => !unsigned.has(file.id ?? null)),
    { photos, equipment, stickers: rows.get('stickers') ?? [], signings, ownPapers },
    {
      folder: input.folder,
      accountId: actor.userId,
    },
  );
  rows.delete('files');
  rows.delete('listing_photos');
  const isComing = new Set(files.map((file) => file.id));
  for (const thing of equipment) if (isComing.has(thing.photo_id ?? null)) thing.photo_id = null;
  for (const sticker of rows.get('stickers') ?? []) {
    if (isComing.has(sticker.water_photo_id ?? null)) sticker.water_photo_id = null;
  }
  for (const signing of signings) if (isComing.has(signing.file_id ?? null)) signing.file_id = null;
  for (const paper of ownPapers) if (isComing.has(paper.file_id ?? null)) paper.file_id = null;

  const stickers = await withCodes(ctx, 'stickers', rows.get('stickers') ?? []);
  const signs = await withCodes(ctx, 'yard_signs', rows.get('yard_signs') ?? []);
  rows.set('stickers', stickers.rows);
  rows.set('yard_signs', signs.rows);

  const rules = rows.get('house_rules') ?? [];
  const writesToTenants = rules.some(sendsMessages) || (await stillSendsMessages(db, clusterId));
  for (const rule of rules) Object.assign(rule, NO_MESSAGES);

  return {
    clusterId,
    state,
    rows,
    files,
    bankLinks: state === 'here' ? lostBankLinks(records.get('bank_lines') ?? [], choice) : [],
    rentals: (records.get('properties') ?? []).map((row) => ({
      id: String(row.id),
      street: String(row.street),
      city: String(row.city),
      nickname: row.nickname === null ? null : String(row.nickname),
      isHere: !choice.isBack('properties', row.id ?? null),
    })),
    stickersToPrint: stickers.newCodes + signs.newCodes,
    stopsMessages: writesToTenants && (rows.get('leases') ?? []).length > 0,
    problem: await problemWith(ctx, rows.get('properties')?.length ?? 0, files),
  };
}

interface Link {
  column: string;
  target: TableName;
  id: Row[string];
}

function linksIn(row: Row, links: Record<string, TableName> = {}): Link[] {
  return Object.entries(links).flatMap(([column, target]) => {
    const value = row[column] ?? null;
    return value === null ? [] : [{ column, target, id: value }];
  });
}

/** What a row can't come back right without. */
const needs = (table: TableName, row: Row): string[] =>
  [...linksIn(row, TABLES[table].partOf), ...linksIn(row, TABLES[table].pointsTo)].map(
    ({ target, id: rowId }) => nameOf(target, rowId),
  );

async function membersOf(db: D1Database, clusterId: string): Promise<string[]> {
  const { results } = await db
    .prepare('SELECT user_id AS id FROM memberships WHERE cluster_id = ?')
    .bind(clusterId)
    .all<{ id: string }>();
  return results.map((member) => member.id);
}

/** House rules that let ypuf write to tenants by itself. It would go by leases and visits from the day of the backup. */
export const NO_MESSAGES = { reminder_days: null, tells_of_visits: 0, warns_of_freeze: 0 };

const sendsMessages = (rule: Row) =>
  rule.reminder_days !== null || rule.tells_of_visits === 1 || rule.warns_of_freeze === 1;

async function stillSendsMessages(db: D1Database, clusterId: string): Promise<boolean> {
  const rule = await db
    .prepare('SELECT reminder_days, tells_of_visits, warns_of_freeze FROM house_rules WHERE cluster_id = ?')
    .bind(clusterId)
    .first<Row>();
  return rule !== null && sendsMessages(rule);
}

/** What somebody said since then counts, not what they said before the backup. */
async function withoutAnswered(db: D1Database, clusterId: string, habits: Row[]): Promise<Row[]> {
  if (habits.length === 0) return [];
  const { results } = await db
    .prepare('SELECT about FROM habits WHERE cluster_id = ?')
    .bind(clusterId)
    .all<{ about: string }>();
  const answered = new Set(results.map(({ about }) => about));
  return habits.filter((habit) => !answered.has(String(habit.about)));
}

/** Names someone made again since. The old ids, and the ones to use instead. */
async function findSameNames(
  db: D1Database,
  clusterId: string,
  names: Row[],
): Promise<Map<Row[string], string>> {
  if (names.length === 0) return new Map();
  const { results } = await db
    .prepare('SELECT id, name FROM expense_names WHERE cluster_id = ?')
    .bind(clusterId)
    .all<{ id: string; name: string }>();
  const now = new Map(results.map((row) => [row.name.toLowerCase(), row.id]));
  return new Map(
    names.flatMap((row): [Row[string], string][] => {
      const same = now.get(String(row.name).toLowerCase());
      return same ? [[row.id ?? null, same]] : [];
    }),
  );
}

/** What people scan, and what makes a new one. */
const CODES = {
  stickers: { column: 'token', create: newToken },
  yard_signs: { column: 'code', create: newCode },
} as const;

/** A code that this person's own ypuf wrote down still opens what they printed. Any other could be a stranger's. */
async function withCodes(
  { db, actor, vault }: AccountContext,
  table: keyof typeof CODES,
  printed: Row[],
): Promise<{ rows: Row[]; newCodes: number }> {
  if (printed.length === 0) return { rows: [], newCodes: 0 };
  const { column, create } = CODES[table];
  const [person, taken] = await db.batch<Record<string, string>>([
    db.prepare('SELECT email FROM "user" WHERE id = ?').bind(actor.userId),
    db
      .prepare(`SELECT ${column} AS code FROM ${table} WHERE ${column} IN (SELECT value FROM json_each(?))`)
      .bind(JSON.stringify(printed.map((row) => row[column]))),
  ]);
  const email = person?.results[0]?.email ?? '';
  const inUse = new Set(taken?.results.map(({ code }) => code));
  const sealedCode = (seal: string) => vault.open(seal, email).catch(() => null);
  const checked = await Promise.all(
    printed.map(async ({ seal, ...row }) => {
      const code = String(row[column]);
      const isTheirs = typeof seal === 'string' && !inUse.has(code) && (await sealedCode(seal)) === code;
      return { row: isTheirs ? row : { ...row, [column]: create() }, isNew: !isTheirs };
    }),
  );
  return { rows: checked.map(({ row }) => row), newCodes: checked.filter(({ isNew }) => isNew).length };
}

function filesToCome(
  files: Row[],
  {
    photos,
    equipment,
    stickers,
    signings,
    ownPapers,
  }: Record<'photos' | 'equipment' | 'stickers' | 'signings' | 'ownPapers', Row[]>,
  { folder, accountId }: { folder: string | null; accountId: string },
): Row[] {
  const listings = Map.groupBy(photos, (photo) => photo.file_id);
  const things = Map.groupBy(equipment, (thing) => thing.photo_id);
  const onStickers = Map.groupBy(stickers, (sticker) => sticker.water_photo_id);
  const papers = new Map(signings.map((signing) => [signing.file_id, signing.id]));
  const own = new Map(ownPapers.map((paper) => [paper.file_id, paper.id]));
  return files.map((file) => ({
    folder,
    ...file,
    account_id: accountId,
    listings_json: JSON.stringify(
      (listings.get(file.id) ?? []).map(({ listing_id, position }) => ({ listing_id, position })),
    ),
    equipment_json: JSON.stringify((things.get(file.id ?? null) ?? []).map((thing) => thing.id)),
    stickers_json: JSON.stringify((onStickers.get(file.id ?? null) ?? []).map((sticker) => sticker.id)),
    signing_id: papers.get(file.id ?? null) ?? null,
    own_paper_id: own.get(file.id ?? null) ?? null,
  }));
}

function lostBankLinks(lines: Row[], choice: Choice): Row[] {
  return lines.flatMap(({ id: lineId = null, rent_entry_id = null, expense_id = null }) =>
    choice.isBack('rent_entries', rent_entry_id) || choice.isBack('expenses', expense_id)
      ? [{ id: lineId, rent_entry_id, expense_id }]
      : [],
  );
}

async function problemWith(ctx: AccountContext, properties: number, files: Row[]): Promise<AppError | null> {
  const { limit, used } = await propertyUsage(ctx);
  if (properties > 0 && limit !== null && used + properties > limit) {
    return propertyLimitReached(
      ctx,
      `This would make ${used + properties} properties, and there is room for ${limit}.`,
    );
  }
  const bytes = files.reduce((sum, file) => sum + Number(file.size_bytes), 0);
  const isTooMuch =
    bytes > 0 && (await storageUsed(ctx.db, ctx.actor.userId)) + bytes > ctx.settings.storageLimitBytes;
  return isTooMuch
    ? new AppError('limit_reached', 'There isn’t enough room for the files in this backup.')
    : null;
}
