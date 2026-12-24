import { CLUSTER_TABLES } from '../export.ts';
import { insertMany, type Row } from '../operations/sql.ts';
import { newToken } from '../sticker.ts';

export interface Place {
  userId: string;
  clusterId: string;
}

interface Storage {
  db: D1Database;
  files: R2Bucket;
}

/** Each statement may carry this much. D1 stops at 2 MB. */
const MOST_CHARACTERS = 1_000_000;
const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;

/** Copies everything in one cluster into another that is empty. Every record in the copy gets an id of its own. */
export async function copyCluster({ db, files }: Storage, from: Place, to: Place): Promise<void> {
  const tables = await db.batch<Row>(
    CLUSTER_TABLES.map((table) =>
      db.prepare(`SELECT * FROM ${table} WHERE cluster_id = ? ORDER BY rowid`).bind(from.clusterId),
    ),
  );
  const ids = new Map([[from.clusterId, to.clusterId]]);
  for (const { id } of tables.flatMap(({ results }) => results)) {
    if (id) ids.set(String(id), crypto.randomUUID());
  }
  const renamed = (rows: Row[]): Row[] =>
    JSON.parse(
      JSON.stringify(rows)
        .replace(UUID, (id) => ids.get(id) ?? id)
        .replaceAll(from.userId, to.userId),
    );
  const statements = tables.flatMap(({ results }, i) => {
    const table = CLUSTER_TABLES[i];
    if (!table) return [];
    const rows = renamed(results).map((row) => ('token' in row ? { ...row, token: newToken() } : row));
    return inParts(rows).map((part) => insertMany(db, table, part));
  });
  // Records point at each other in every direction, so the links are checked once all of them are there.
  await db.batch([
    db.prepare('PRAGMA defer_foreign_keys = on'),
    db
      .prepare('UPDATE clusters SET name = (SELECT name FROM clusters WHERE id = ?) WHERE id = ?')
      .bind(from.clusterId, to.clusterId),
    ...statements,
  ]);
  await copyBytes(files, tables[CLUSTER_TABLES.indexOf('files')]?.results ?? [], ids);
}

function inParts(rows: Row[]): Row[][] {
  const parts: Row[][] = [];
  let room = 0;
  for (const row of rows) {
    const size = JSON.stringify(row).length;
    if (size > room) {
      parts.push([]);
      room = MOST_CHARACTERS;
    }
    parts.at(-1)?.push(row);
    room -= size;
  }
  return parts;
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
