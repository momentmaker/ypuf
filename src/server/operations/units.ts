import { z } from 'zod';
import type { Unit } from '../../shared/records.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { clusterChange } from '../operation.ts';
import { id, line } from './fields.ts';
import { clusterOf, insertMany, type Row } from './sql.ts';

const MOST_UNITS = 200;

const unitFields = {
  name: line(60).describe('Such as "A", "102", or "Garage apartment"'),
  bedrooms: z.number().min(0).max(1000).nullable().optional(),
  bathrooms: z.number().min(0).max(1000).multipleOf(0.25).nullable().optional(),
  squareFeet: z.number().int().min(1).max(10_000_000).nullable().optional(),
};

/** For a property that is being added. */
export const newUnits = z.array(z.strictObject(unitFields)).max(MOST_UNITS);

type UnitFields = z.infer<typeof newUnits>[number];

/** A subquery for the units of the property `p`, as JSON, in their order. */
export const UNITS_OF_P = `(
  SELECT json_group_array(json_object(
    'id', id, 'name', name, 'bedrooms', bedrooms, 'bathrooms', bathrooms, 'squareFeet', square_feet))
  FROM (SELECT * FROM units WHERE property_id = p.id ORDER BY position))`;

function refuseRepeatedNames(units: UnitFields[]): void {
  const names = units.map(({ name }) => name.toLowerCase());
  if (new Set(names).size !== names.length) {
    throw new AppError('invalid_input', 'Two units have the same name.');
  }
}

export function unitRows(
  place: { clusterId: string; propertyId: string },
  units: (UnitFields & { id?: string | undefined })[],
): Row[] {
  refuseRepeatedNames(units);
  return units.map((unit, position) => ({
    id: unit.id ?? crypto.randomUUID(),
    cluster_id: place.clusterId,
    property_id: place.propertyId,
    name: unit.name,
    bedrooms: unit.bedrooms ?? null,
    bathrooms: unit.bathrooms ?? null,
    square_feet: unit.squareFeet ?? null,
    position,
  }));
}

async function unitsOf(ctx: ClusterContext, propertyId: string): Promise<Unit[]> {
  const { results } = await ctx.db
    .prepare(
      `SELECT id, name, bedrooms, bathrooms, square_feet AS squareFeet
       FROM units WHERE property_id = ? AND cluster_id = ? ORDER BY position`,
    )
    .bind(propertyId, ctx.clusterId)
    .all<Unit>();
  return results;
}

/** Null stands for the whole place, so there is nothing to find. */
export async function requireUnit(
  ctx: ClusterContext,
  propertyId: string,
  unitId: string | null | undefined,
): Promise<Unit | null> {
  if (!unitId) return null;
  const unit = (await unitsOf(ctx, propertyId)).find((one) => one.id === unitId);
  if (!unit) throw notFound('unit');
  return unit;
}

function unitClusterOf(db: D1Database, unitId: string): Promise<string | null> {
  return db.prepare('SELECT cluster_id FROM units WHERE id = ?').bind(unitId).first<string>('cluster_id');
}

export const unitOperations = [
  clusterChange({
    name: 'set_units',
    description:
      'Say which separate rentals a property has, such as the two sides of a duplex or a garage apartment. Send every unit, in order. Keep the id of a unit that is already there, and leave it out for a new one. A single home has no units.',
    input: z.strictObject({
      propertyId: id,
      units: z.array(z.strictObject({ unitId: id.optional(), ...unitFields })).max(MOST_UNITS),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, units }) {
      const before = await unitsOf(ctx, propertyId);
      const kept = new Set(units.flatMap(({ unitId }) => unitId ?? []));
      const missing = before.find((unit) => !kept.has(unit.id));
      if (missing) {
        throw new AppError(
          'invalid_input',
          `${missing.name} is missing from the list. Use delete_unit to remove a unit.`,
        );
      }
      if (kept.size > before.length) throw notFound('unit');
      const rows = unitRows(
        { clusterId: ctx.clusterId, propertyId },
        units.map(({ unitId, ...unit }) => ({ ...unit, id: unitId })),
      );
      return {
        statements: [
          ctx.db
            .prepare('UPDATE properties SET updated_at = ? WHERE id = ? AND cluster_id = ?')
            .bind(ctx.now.toISOString(), propertyId, ctx.clusterId),
          // Names are unique at a property. Two units that trade names would collide halfway through.
          ctx.db.prepare("UPDATE units SET name = id || ' ' || name WHERE property_id = ?").bind(propertyId),
          insertMany(
            ctx.db,
            'units',
            rows,
            `true ON CONFLICT (id) DO UPDATE SET name = excluded.name, bedrooms = excluded.bedrooms,
               bathrooms = excluded.bathrooms, square_feet = excluded.square_feet, position = excluded.position`,
          ),
        ],
        refused: notFound('property'),
        summary: `Set the units: ${units.map(({ name }) => name).join(', ')}`,
        targetId: propertyId,
        before: { units: before },
        result: { units: rows.map((row) => ({ id: row.id, name: row.name })) },
      };
    },
  }),

  clusterChange({
    name: 'delete_unit',
    description:
      'Remove a unit from a property. Its records stay with the property. Its sticker stops working.',
    input: z.strictObject({ unitId: id }),
    role: 'admin',
    findCluster: (db, input) => unitClusterOf(db, input.unitId),
    access: 'approval',
    async change(ctx, { unitId }) {
      const unit = await ctx.db
        .prepare(
          `SELECT u.name, p.street, p.city FROM units u JOIN properties p ON p.id = u.property_id
           WHERE u.id = ? AND u.cluster_id = ?`,
        )
        .bind(unitId, ctx.clusterId)
        .first<{ name: string; street: string; city: string }>();
      if (!unit) throw notFound('unit');
      const { results: ads } = await ctx.db
        .prepare('SELECT id FROM listings WHERE unit_id = ? AND is_open = 1')
        .bind(unitId)
        .all<{ id: string }>();
      return {
        statements: [
          ctx.db.prepare('DELETE FROM units WHERE id = ? AND cluster_id = ?').bind(unitId, ctx.clusterId),
          // Otherwise the sign would offer the whole place for the rent of the unit.
          ctx.db
            .prepare(
              'UPDATE listings SET is_open = 0 WHERE unit_id IS NULL AND id IN (SELECT value FROM json_each(?))',
            )
            .bind(JSON.stringify(ads.map(({ id: listingId }) => listingId))),
        ],
        refused: notFound('unit'),
        summary: `Delete unit ${unit.name} at ${unit.street}, ${unit.city}`,
        targetId: unitId,
        before: unit,
        result: { deleted: true },
      };
    },
  }),
];
