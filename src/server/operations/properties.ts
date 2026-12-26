import { z } from 'zod';
import { BUILDING_IDS } from '../../shared/buildings.ts';
import { fromCents, toCents } from '../../shared/money.ts';
import {
  PROPERTY_KINDS,
  type Property,
  type PropertyOwner,
  type PropertyWithOwners,
} from '../../shared/records.ts';
import { hasRoomForProperties, propertyLimitReached } from '../accounts.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { sweepDeletedFiles } from '../files.ts';
import { clusterChange, clusterRead } from '../operation.ts';
import { date, house, id, line, paragraph, price, userId, year } from './fields.ts';
import {
  alongWith,
  assignments,
  clusterOf,
  insertMany,
  insertValues,
  type Row,
  withoutUndefined,
} from './sql.ts';
import { newUnits, UNITS_OF_P, unitRows } from './units.ts';

const requiredFields = {
  street: line(200).describe('Street address, with unit number if there is one'),
  city: line(100),
  state: z.string().regex(/^[A-Z]{2}$/, 'Use a two-letter state such as TX'),
  zip: z.string().regex(/^\d{5}(-\d{4})?$/, 'Use a ZIP code such as 78664'),
  kind: z
    .enum(PROPERTY_KINDS)
    .describe('A duplex or larger building on one deed is a single multi_family property with units'),
};

const optionalFields = {
  building: z
    .enum(BUILDING_IDS)
    .nullable()
    .optional()
    .describe(
      'What people call it. Listings and property tax comparisons go by it. "manufactured" is a mobile home',
    ),
  county: line(100).nullable().optional().describe('County name without the word County'),
  nickname: line(100).nullable().optional(),
  bedrooms: z.number().min(0).max(1000).nullable().optional(),
  bathrooms: z.number().min(0).max(1000).multipleOf(0.25).nullable().optional(),
  squareFeet: z.number().int().min(1).max(10_000_000).nullable().optional(),
  yearBuilt: year.nullable().optional(),
  purchasedOn: date.nullable().optional(),
  purchasePrice: price.nullable().optional(),
  landSharePercent: z
    .number()
    .min(0)
    .max(100)
    .multipleOf(0.01)
    .nullable()
    .optional()
    .describe(
      "The land's part of the price, which is never depreciated. Usually the county's land value divided by its total value when the place was bought",
    ),
  inServiceOn: date
    .nullable()
    .optional()
    .describe('The day it was first ready to rent. Leave out when that is the day it was bought'),
  notes: paragraph.nullable().optional(),
  house: house.nullable().optional(),
};

/** Everything a new property can say about itself. */
export const propertyFields = {
  ...requiredFields,
  ...optionalFields,
  units: newUnits
    .optional()
    .describe('The separate rentals in it, such as the two sides of a duplex. Leave out for a single home'),
};

const createInput = z.strictObject({ clusterId: id, ...propertyFields });
const updateInput = z.strictObject({
  propertyId: id,
  ...z.object(requiredFields).partial().shape,
  ...optionalFields,
});

type PropertyFields = Omit<z.infer<typeof updateInput>, 'propertyId'>;

const SELECT_PROPERTY = `
  SELECT p.id, p.cluster_id AS clusterId, p.account_id AS accountId, p.street, p.city, p.state, p.zip, p.county,
         p.kind, p.building, p.nickname, p.bedrooms, p.bathrooms, p.square_feet AS squareFeet, p.year_built AS yearBuilt,
         p.purchased_on AS purchasedOn, p.purchase_price_cents AS purchasePriceCents,
         p.land_share_basis_points / 100.0 AS landSharePercent, p.in_service_on AS inServiceOn, p.notes,
         p.house_json AS houseJson, ${UNITS_OF_P} AS unitsJson,
         p.created_at AS createdAt, p.updated_at AS updatedAt
  FROM properties p`;

type PropertyRow = Omit<Property, 'purchasePrice' | 'house' | 'units'> & {
  purchasePriceCents: number | null;
  houseJson: string | null;
  unitsJson: string;
};

export function propertyColumns(fields: PropertyFields): Row {
  return withoutUndefined({
    street: fields.street,
    city: fields.city,
    state: fields.state,
    zip: fields.zip,
    kind: fields.kind,
    building: fields.building,
    county: fields.county,
    nickname: fields.nickname,
    bedrooms: fields.bedrooms,
    bathrooms: fields.bathrooms,
    square_feet: fields.squareFeet,
    year_built: fields.yearBuilt,
    purchased_on: fields.purchasedOn,
    purchase_price_cents:
      typeof fields.purchasePrice === 'string' ? toCents(fields.purchasePrice) : fields.purchasePrice,
    land_share_basis_points:
      typeof fields.landSharePercent === 'number'
        ? Math.round(fields.landSharePercent * 100)
        : fields.landSharePercent,
    in_service_on: fields.inServiceOn,
    notes: fields.notes,
    house_json: fields.house ? JSON.stringify(fields.house) : fields.house,
  });
}

function present({ purchasePriceCents, houseJson, unitsJson, ...row }: PropertyRow): Property {
  return {
    ...row,
    purchasePrice: purchasePriceCents === null ? null : fromCents(purchasePriceCents),
    house: houseJson === null ? null : JSON.parse(houseJson),
    units: JSON.parse(unitsJson),
  };
}

export function propertyLabel(property: { street: string; city: string }): string {
  return `${property.street}, ${property.city}`;
}

async function findProperty(ctx: ClusterContext, propertyId: string): Promise<PropertyRow> {
  const row = await ctx.db
    .prepare(`${SELECT_PROPERTY} WHERE p.id = ? AND p.cluster_id = ?`)
    .bind(propertyId, ctx.clusterId)
    .first<PropertyRow>();
  if (!row) throw notFound('property');
  return row;
}

async function findOwners(ctx: ClusterContext, propertyId: string): Promise<PropertyOwner[]> {
  const { results } = await ctx.db
    .prepare(
      `SELECT o.id AS ownerId, o.name, o.kind, po.share_basis_points / 100.0 AS percent
       FROM property_owners po JOIN owners o ON o.id = po.owner_id
       WHERE po.property_id = ? ORDER BY po.share_basis_points DESC, o.name`,
    )
    .bind(propertyId)
    .all<PropertyOwner>();
  return results;
}

export const propertyOperations = [
  clusterRead({
    name: 'list_properties',
    description: 'List the properties in a cluster.',
    input: z.strictObject({ clusterId: id }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx): Promise<Property[]> {
      const { results } = await ctx.db
        .prepare(`${SELECT_PROPERTY} WHERE p.cluster_id = ? ORDER BY p.created_at, p.rowid`)
        .bind(ctx.clusterId)
        .all<PropertyRow>();
      return results.map(present);
    },
  }),

  clusterRead({
    name: 'get_property',
    description: 'Get one property, including who owns it and in what shares.',
    input: z.strictObject({ propertyId: id }),
    role: 'viewer',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    async read(ctx, { propertyId }): Promise<PropertyWithOwners> {
      const property = await findProperty(ctx, propertyId);
      return { ...present(property), owners: await findOwners(ctx, propertyId) };
    },
  }),

  clusterChange({
    name: 'create_property',
    description: 'Add a property to a cluster. It counts toward the property limit of the person adding it.',
    input: createInput,
    role: 'manager',
    findCluster: async (_db, input) => input.clusterId,
    access: 'write',
    async change(ctx, { clusterId, units = [], ...fields }) {
      const propertyId = crypto.randomUUID();
      const { userId: accountId } = ctx.actor;
      const createdAt = ctx.now.toISOString();
      const row = insertValues({
        id: propertyId,
        cluster_id: clusterId,
        account_id: accountId,
        ...propertyColumns(fields),
        created_at: createdAt,
        updated_at: createdAt,
      });
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO properties (${row.columns}) SELECT ${row.placeholders} WHERE ${hasRoomForProperties('?', '1', '?')}`,
            )
            .bind(...row.values, accountId, accountId, ctx.settings.propertyLimit),
          ...(units.length > 0
            ? [
                insertMany(
                  ctx.db,
                  'units',
                  unitRows({ clusterId, propertyId }, units),
                  "EXISTS (SELECT 1 FROM properties WHERE id = value ->> '$.property_id')",
                ),
              ]
            : []),
        ],
        refused: propertyLimitReached(ctx, 'This account is at the property limit.'),
        summary: `Add ${propertyLabel(fields)}`,
        targetId: propertyId,
        result: { id: propertyId },
      };
    },
  }),

  clusterChange({
    name: 'update_property',
    description:
      'Change details of a property. Send only the fields to change. Null clears an optional field.',
    input: updateInput,
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, ...fields }) {
      const { set, values } = assignments(propertyColumns(fields));
      const before = await findProperty(ctx, propertyId);
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE properties SET ${set}, updated_at = ? WHERE id = ? AND cluster_id = ?`)
            .bind(...values, ctx.now.toISOString(), propertyId, ctx.clusterId),
        ],
        refused: notFound('property'),
        summary: `Edit ${propertyLabel(before)}`,
        targetId: propertyId,
        before: present(before),
        result: { id: propertyId },
      };
    },
  }),

  clusterChange({
    name: 'set_property_owners',
    description:
      'Replace who owns a property, and in what shares. Shares may add up to less than 100 while details are missing. Create the owners first with create_owner.',
    input: z.strictObject({
      propertyId: id,
      owners: z
        .array(z.strictObject({ ownerId: id, percent: z.number().min(0.01).max(100).multipleOf(0.01) }))
        .max(50),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, owners }) {
      const shares = owners.map((o) => ({ ownerId: o.ownerId, basisPoints: Math.round(o.percent * 100) }));
      if (shares.reduce((sum, share) => sum + share.basisPoints, 0) > 10_000) {
        throw new AppError('invalid_input', 'Ownership shares add up to more than 100%.');
      }
      if (new Set(shares.map((share) => share.ownerId)).size !== shares.length) {
        throw new AppError('invalid_input', 'An owner is listed twice.');
      }
      for (const { ownerId } of shares) {
        if ((await clusterOf(ctx.db, 'owners', ownerId)) !== ctx.clusterId) throw notFound('owner');
      }
      const property = await findProperty(ctx, propertyId);
      return {
        statements: [
          ctx.db
            .prepare('UPDATE properties SET updated_at = ? WHERE id = ? AND cluster_id = ?')
            .bind(ctx.now.toISOString(), propertyId, ctx.clusterId),
          ctx.db.prepare('DELETE FROM property_owners WHERE property_id = ?').bind(propertyId),
          ...shares.map((share) =>
            ctx.db
              .prepare(
                'INSERT INTO property_owners (property_id, owner_id, cluster_id, share_basis_points) VALUES (?, ?, ?, ?)',
              )
              .bind(propertyId, share.ownerId, ctx.clusterId, share.basisPoints),
          ),
        ],
        refused: notFound('property'),
        summary: `Set the owners of ${propertyLabel(property)}`,
        targetId: propertyId,
        before: { owners: await findOwners(ctx, propertyId) },
        result: { id: propertyId },
      };
    },
  }),

  clusterChange({
    name: 'transfer_property',
    description: "Move a property to another member's account. It then counts toward their property limit.",
    input: z.strictObject({ propertyId: id, toUserId: userId }),
    role: 'admin',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'approval',
    async change(ctx, { propertyId, toUserId }) {
      const recipient = await ctx.db
        .prepare(
          `SELECT COALESCE(NULLIF(u.name, ''), u.email) AS name
           FROM memberships m JOIN "user" u ON u.id = m.user_id WHERE m.cluster_id = ? AND m.user_id = ?`,
        )
        .bind(ctx.clusterId, toUserId)
        .first<{ name: string }>();
      if (!recipient) throw notFound('member');
      const property = await findProperty(ctx, propertyId);
      return {
        statements: [
          ctx.db
            .prepare(
              `UPDATE properties SET account_id = ?1, updated_at = ?2
               WHERE id = ?3 AND cluster_id = ?4
                 AND EXISTS (SELECT 1 FROM memberships WHERE cluster_id = ?4 AND user_id = ?1)
                 AND (account_id = ?1 OR (SELECT count(*) FROM properties WHERE account_id = ?1)
                      < COALESCE((SELECT property_limit FROM account_limits WHERE user_id = ?1), ?5))`,
            )
            .bind(toUserId, ctx.now.toISOString(), propertyId, ctx.clusterId, ctx.settings.propertyLimit),
        ],
        refused: propertyLimitReached(ctx, `${recipient.name} is at the property limit.`),
        summary: `Transfer ${propertyLabel(property)} to ${recipient.name}`,
        targetId: propertyId,
        before: { accountId: property.accountId },
        result: { id: propertyId },
      };
    },
  }),

  clusterChange({
    name: 'delete_property',
    description: 'Permanently delete a property and all of its records. Suggest an export first.',
    input: z.strictObject({ propertyId: id }),
    role: 'admin',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'approval',
    async change(ctx, { propertyId }) {
      const property = await findProperty(ctx, propertyId);
      const counts = await ctx.db
        .prepare(
          `SELECT (SELECT count(*) FROM expenses WHERE property_id = ?1) AS expenses,
                  (SELECT count(*) FROM files WHERE property_id = ?1
                     OR expense_id IN (SELECT id FROM expenses WHERE property_id = ?1)) AS files,
                  (SELECT count(*) FROM repairs WHERE property_id = ?1) AS repairs`,
        )
        .bind(propertyId)
        .first<{ expenses: number; files: number; repairs: number }>();
      const contents = alongWith(
        [counts?.expenses ?? 0, 'expense'],
        [counts?.repairs ?? 0, 'repair'],
        [counts?.files ?? 0, 'file'],
      );
      return {
        statements: [
          ctx.db
            .prepare('DELETE FROM properties WHERE id = ? AND cluster_id = ?')
            .bind(propertyId, ctx.clusterId),
        ],
        refused: notFound('property'),
        summary: `Delete ${propertyLabel(property)}${contents}`,
        targetId: propertyId,
        before: present(property),
        afterwards: () => sweepDeletedFiles(ctx.db, ctx.files, ctx.now),
        result: { deleted: true },
      };
    },
  }),
];
