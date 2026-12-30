import type { ClusterContext } from '../context.ts';
import { notFound } from '../errors.ts';

/** A photo that one record shows, such as the label in the house book, has to be of the same property. */
export async function requirePhoto(
  ctx: ClusterContext,
  propertyId: string,
  photoId: string | null | undefined,
): Promise<void> {
  if (!photoId) return;
  const photo = await ctx.db
    .prepare(`SELECT 1 FROM files WHERE id = ? AND cluster_id = ? AND property_id = ? AND kind = 'photo'`)
    .bind(photoId, ctx.clusterId, propertyId)
    .first();
  if (!photo) throw notFound('photo');
}

/** Unless something else shows it, such as a listing. */
export const deleteUnusedPhoto = (ctx: ClusterContext, photoId: string | null): D1PreparedStatement =>
  ctx.db
    .prepare(
      `DELETE FROM files WHERE id = ?1 AND cluster_id = ?2 AND kind = 'photo' AND repair_id IS NULL AND lease_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM equipment WHERE photo_id = ?1)
         AND NOT EXISTS (SELECT 1 FROM stickers WHERE water_photo_id = ?1)
         AND NOT EXISTS (SELECT 1 FROM listing_photos WHERE file_id = ?1)`,
    )
    .bind(photoId, ctx.clusterId);
