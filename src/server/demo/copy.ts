import { CLUSTER_TABLES } from '../export.ts';
import { insertInParts, type Row } from '../operations/sql.ts';
import { newToken } from '../sticker.ts';
import { newCode } from '../yard-sign.ts';

export interface Place {
  userId: string;
  clusterId: string;
}

interface Storage {
  db: D1Database;
  files: R2Bucket;
}

/** An export leaves out what others ask nearby, because it can be looked up again. A guest can't. */
const COPIED = [...CLUSTER_TABLES, 'rent_lookups'];

const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;

/** Copies everything in one cluster into another that is empty. Every record in the copy gets an id of its own. */
export async function copyCluster({ db, files }: Storage, from: Place, to: Place): Promise<void> {
  const tables = await db.batch<Row>(
    COPIED.map((table) =>
      db.prepare(`SELECT * FROM ${table} WHERE cluster_id = ? ORDER BY rowid`).bind(from.clusterId),
    ),
  );
  const ids = new Map([
    [from.clusterId, to.clusterId],
    [from.userId, to.userId],
  ]);
  const newIdFor = (id: string): string => {
    const known = ids.get(id) ?? crypto.randomUUID();
    ids.set(id, known);
    return known;
  };
  const renamed = (rows: Row[]): Row[] => JSON.parse(JSON.stringify(rows).replace(UUID, newIdFor));
  const statements = tables.flatMap(({ results }, i) => {
    const table = COPIED[i];
    if (!table) return [];
    const rows = renamed(results).map((row) => ({
      ...row,
      ...('token' in row && { token: newToken() }),
      ...('code' in row && { code: newCode() }),
      // A link to sign opens the sample's paper, and no two may be the same.
      ...('token_hash' in row && { token_hash: null }),
      ...('reminder_hash' in row && { reminder_hash: null }),
    }));
    return insertInParts(db, table, rows);
  });
  // Records point at each other in every direction, so the links are checked once all of them are there.
  await db.batch([
    db.prepare('PRAGMA defer_foreign_keys = on'),
    db
      .prepare('UPDATE clusters SET name = (SELECT name FROM clusters WHERE id = ?) WHERE id = ?')
      .bind(from.clusterId, to.clusterId),
    ...statements,
  ]);
  await copyBytes(files, tables[COPIED.indexOf('files')]?.results ?? [], ids);
}

async function copyBytes(files: R2Bucket, rows: Row[], ids: ReadonlyMap<string, string>): Promise<void> {
  await Promise.all(
    rows.map(async (row) => {
      const original = await files.get(String(row.id));
      const id = ids.get(String(row.id));
      if (!original || !id) throw new Error(`The sample's file ${row.id} has no bytes`);
      await files.put(id, await original.arrayBuffer(), { httpMetadata: original.httpMetadata ?? {} });
    }),
  );
}
