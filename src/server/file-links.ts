/** Both remember what pointed to a file while it is away. */
type Away = 'files_to_come' | 'trashed_files';

/** Points everything at the files again that did before. For files that are back in the books, and nothing else. */
export function linkAgain(
  db: D1Database,
  from: Away,
  clusterId: string,
  fileIds: readonly string[],
): D1PreparedStatement[] {
  const isBack = `t.cluster_id = ?1 AND t.id IN (SELECT value FROM json_each(?2))
    AND EXISTS (SELECT 1 FROM files WHERE id = t.id AND cluster_id = t.cluster_id)`;
  const papers = from === 'files_to_come' ? ['signing_id', 'own_paper_id'] : ['signing_id'];
  const tableOf = (column: string) => (column === 'signing_id' ? 'signings' : 'own_papers');
  return [
    `INSERT INTO listing_photos (listing_id, file_id, cluster_id, position)
     SELECT l.id, t.id, t.cluster_id, value ->> '$.position'
     FROM ${from} t, json_each(t.listings_json) JOIN listings l ON l.id = value ->> '$.listing_id'
     WHERE ${isBack} AND l.cluster_id = t.cluster_id ON CONFLICT DO NOTHING`,
    `UPDATE equipment SET photo_id = t.id FROM ${from} t, json_each(t.equipment_json) thing
     WHERE ${isBack} AND equipment.id = thing.value AND equipment.cluster_id = t.cluster_id
       AND equipment.photo_id IS NULL`,
    `UPDATE stickers SET water_photo_id = t.id FROM ${from} t, json_each(t.stickers_json) sticker
     WHERE ${isBack} AND stickers.id = sticker.value AND stickers.cluster_id = t.cluster_id
       AND stickers.water_photo_id IS NULL`,
    ...papers.map(
      (column) =>
        `UPDATE ${tableOf(column)} SET file_id = t.id FROM ${from} t
         WHERE ${isBack} AND ${tableOf(column)}.id = t.${column} AND ${tableOf(column)}.cluster_id = t.cluster_id
           AND ${tableOf(column)}.file_id IS NULL`,
    ),
  ].map((sql) => db.prepare(sql).bind(clusterId, JSON.stringify(fileIds)));
}
