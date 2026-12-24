import { z } from 'zod';
import { placeType, unitWords } from '../../shared/buildings.ts';
import { listingAddress, listingFacts, listingGaps, listingWording } from '../../shared/listings.ts';
import { fromCents, toCents } from '../../shared/money.ts';
import { type Playbook, type PlaybookListing, RULES_FOR_EVERY_PLAYBOOK } from '../../shared/playbook.ts';
import {
  LISTING_STATUSES,
  type Listing,
  type ListingDetail,
  type ListingPlace,
  type PostingPackage,
  type Property,
} from '../../shared/records.ts';
import { checkWording, WORDING_NOTE } from '../../shared/wording.ts';
import type { ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { accountRead, clusterChange, clusterRead } from '../operation.ts';
import { playbooks, USUAL_PLAYBOOK } from '../playbooks.ts';
import { date, id, line, paragraph, positivePrice, price } from './fields.ts';
import { assignments, clusterOf, insertMany, insertValues, type Row, withoutUndefined } from './sql.ts';
import { requireUnit } from './units.ts';

const MOST_PHOTOS = 50;

const listingFields = {
  headline: line(120).nullable().optional().describe('Describe the place, not who should live there'),
  description: paragraph
    .nullable()
    .optional()
    .describe('No phone number, email address, or link: sites turn those away. Check it with check_wording.'),
  rent: positivePrice.nullable().optional().describe('For one month, in dollars as text, such as "1850.00"'),
  deposit: price
    .refine((value) => !value.startsWith('-'), 'Must not be negative')
    .nullable()
    .optional(),
  availableOn: date.nullable().optional(),
  leaseMonths: z.number().int().min(1).max(60).nullable().optional().describe('1 is month to month'),
  pets: line(200).nullable().optional().describe('Such as "Cats and small dogs, $300 deposit"'),
  parking: line(200).nullable().optional(),
  laundry: line(200).nullable().optional(),
  utilitiesIncluded: line(200).nullable().optional().describe('What the rent includes, or "None"'),
  otherFacts: paragraph.nullable().optional(),
  contact: line(200).nullable().optional().describe('How renters should reach the owner'),
};
const photoIds = z
  .array(id)
  .max(MOST_PHOTOS)
  .optional()
  .describe(
    "The property's photos to use, in the order to show them, front of the home first. Replaces the list.",
  );
const unitId = id.nullable().optional().describe('Which unit is for rent. Leave out for the whole place.');
const webAddress = z
  .url({ protocol: /^https?$/, message: 'Use the full address of the post, starting with https://' })
  .max(2000);
const site = line(60).describe('Such as "Zillow" or "Nextdoor"');

type ListingFields = z.infer<z.ZodObject<typeof listingFields>> & {
  unitId?: string | null | undefined;
  status?: string | undefined;
};

type OwnColumns = Omit<Listing, 'rent' | 'deposit' | 'place' | 'photos' | 'posts'>;
type PlaceColumns = Omit<ListingPlace, 'type' | 'hasUnits'> &
  Pick<Property, 'building'> & { hasUnits: number };
type ListingRow = OwnColumns &
  PlaceColumns & {
    rentCents: number | null;
    depositCents: number | null;
    photosJson: string;
    postsJson: string;
  };

/**
 * A unit's own size, or the property's when the unit doesn't say.
 * A photo that was moved to another property, or turned out to be a receipt, drops out by itself.
 */
const SELECT_LISTING = `
  SELECT l.id, l.cluster_id AS clusterId, l.property_id AS propertyId, l.unit_id AS unitId, u.name AS unit, l.status,
         l.headline, l.description, l.rent_cents AS rentCents, l.deposit_cents AS depositCents,
         l.available_on AS availableOn, l.lease_months AS leaseMonths, l.pets, l.parking, l.laundry,
         l.utilities_included AS utilitiesIncluded, l.other_facts AS otherFacts, l.contact,
         l.created_at AS createdAt, l.updated_at AS updatedAt,
         p.street, p.city, p.state, p.zip, p.kind, p.building, p.year_built AS yearBuilt,
         COALESCE(u.bedrooms, p.bedrooms) AS bedrooms, COALESCE(u.bathrooms, p.bathrooms) AS bathrooms,
         COALESCE(u.square_feet, p.square_feet) AS squareFeet,
         EXISTS (SELECT 1 FROM units WHERE property_id = p.id) AS hasUnits,
         (SELECT json_group_array(json_object(
            'id', id, 'name', name, 'contentType', content_type, 'sizeBytes', size_bytes))
          FROM (SELECT f.* FROM listing_photos lp
                JOIN files f ON f.id = lp.file_id AND f.kind = 'photo' AND f.property_id = l.property_id
                WHERE lp.listing_id = l.id ORDER BY lp.position)) AS photosJson,
         (SELECT json_group_array(json_object(
            'id', id, 'site', site, 'url', url, 'postedOn', posted_on, 'takenDownOn', taken_down_on))
          FROM (SELECT * FROM listing_posts WHERE listing_id = l.id
                ORDER BY taken_down_on IS NOT NULL, posted_on DESC, rowid DESC)) AS postsJson
  FROM listings l JOIN properties p ON p.id = l.property_id LEFT JOIN units u ON u.id = l.unit_id`;

function toColumns(fields: ListingFields): Row {
  return withoutUndefined({
    unit_id: fields.unitId,
    status: fields.status,
    headline: fields.headline,
    description: fields.description,
    rent_cents: typeof fields.rent === 'string' ? toCents(fields.rent) : fields.rent,
    deposit_cents: typeof fields.deposit === 'string' ? toCents(fields.deposit) : fields.deposit,
    available_on: fields.availableOn,
    lease_months: fields.leaseMonths,
    pets: fields.pets,
    parking: fields.parking,
    laundry: fields.laundry,
    utilities_included: fields.utilitiesIncluded,
    other_facts: fields.otherFacts,
    contact: fields.contact,
  });
}

function present(row: ListingRow): Listing {
  const { rentCents, depositCents, photosJson, postsJson, ...rest } = row;
  const {
    street,
    city,
    state,
    zip,
    kind,
    building,
    bedrooms,
    bathrooms,
    squareFeet,
    yearBuilt,
    hasUnits,
    ...own
  } = rest;
  return {
    ...own,
    rent: rentCents === null ? null : fromCents(rentCents),
    deposit: depositCents === null ? null : fromCents(depositCents),
    place: {
      street,
      city,
      state,
      zip,
      kind,
      type: placeType({ building, kind }),
      hasUnits: hasUnits === 1,
      bedrooms,
      bathrooms,
      squareFeet,
      yearBuilt,
    },
    photos: JSON.parse(photosJson),
    posts: JSON.parse(postsJson),
  };
}

const withChecks = (listing: Listing): ListingDetail => ({
  ...listing,
  gaps: listingGaps(listing),
  wording: listingWording(listing),
});

async function findListing(ctx: ClusterContext, listingId: string): Promise<Listing> {
  const row = await ctx.db
    .prepare(`${SELECT_LISTING} WHERE l.id = ? AND l.cluster_id = ?`)
    .bind(listingId, ctx.clusterId)
    .first<ListingRow>();
  if (!row) throw notFound('listing');
  return present(row);
}

/** Null when the listing is gone. */
export function propertyOfListing(ctx: ClusterContext, listingId: string): Promise<string | null> {
  return ctx.db
    .prepare('SELECT property_id FROM listings WHERE id = ? AND cluster_id = ?')
    .bind(listingId, ctx.clusterId)
    .first<string>('property_id');
}

function listingLabel({
  place,
  unit,
}: {
  place: { street: string; city: string };
  unit: string | null;
}): string {
  return [place.street, ...(unit === null ? [] : [unitWords(unit)]), place.city].join(', ');
}

/** Only the property's own photos, so that a receipt never ends up on a rental site. */
async function requirePhotos(ctx: ClusterContext, propertyId: string, ids: string[]): Promise<void> {
  if (new Set(ids).size !== ids.length) throw new AppError('invalid_input', 'A photo is listed twice.');
  const { results } = await ctx.db
    .prepare(
      `SELECT id FROM files WHERE id IN (SELECT value FROM json_each(?)) AND cluster_id = ? AND property_id = ?
         AND kind = 'photo' AND content_type LIKE 'image/%'`,
    )
    .bind(JSON.stringify(ids), ctx.clusterId, propertyId)
    .all<{ id: string }>();
  if (results.length !== ids.length) {
    throw new AppError('invalid_input', 'Use photos that are attached to this property.');
  }
}

function setPhotos(ctx: ClusterContext, listingId: string, ids: string[]): D1PreparedStatement[] {
  const rows = ids.map((file_id, position) => ({
    listing_id: listingId,
    file_id,
    cluster_id: ctx.clusterId,
    position,
  }));
  const clear = ctx.db.prepare('DELETE FROM listing_photos WHERE listing_id = ?').bind(listingId);
  if (rows.length === 0) return [clear];
  return [
    clear,
    insertMany(
      ctx.db,
      'listing_photos',
      rows,
      "EXISTS (SELECT 1 FROM files WHERE id = value ->> '$.file_id')",
    ),
  ];
}

function requirePlaybook(name: string): Playbook {
  const playbook = playbooks.get(name);
  if (playbook) return playbook;
  throw new AppError(
    'not_found',
    `There is no playbook ${name}. There is ${[...playbooks.keys()].join(', ')}.`,
  );
}

function packageFor(ctx: ClusterContext, listing: Listing, playbook: Playbook): PostingPackage {
  return {
    listingId: listing.id,
    address: listingAddress(listing),
    headline: listing.headline,
    description: listing.description,
    facts: listingFacts(listing, ctx.now.toISOString().slice(0, 10)),
    photos: listing.photos.map((photo) => ({
      ...photo,
      url: new URL(`/api/files/${photo.id}`, ctx.settings.appUrl).toString(),
    })),
    allPhotosUrl: new URL(`/api/listings/${listing.id}/photos`, ctx.settings.appUrl).toString(),
    posts: listing.posts,
    gaps: listingGaps(listing),
    wording: listingWording(listing),
    playbook,
    rules: RULES_FOR_EVERY_PLAYBOOK,
    afterwards:
      'Once the owner says it’s up, record it with record_listing_post: the site, the address of the post, and the day. If you aren’t connected to ypuf, give the owner the address so they can.',
  };
}

export const listingOperations = [
  clusterRead({
    name: 'list_listings',
    description:
      'List the rentals being advertised, newest first, with what is missing before each can go up and where it is posted.',
    input: z.strictObject({ clusterId: id, propertyId: id.optional() }),
    role: 'viewer',
    findCluster: async (_db, input) => input.clusterId,
    async read(ctx, { propertyId }): Promise<ListingDetail[]> {
      const { results } = await ctx.db
        .prepare(
          `${SELECT_LISTING} WHERE l.cluster_id = ?1 AND (?2 IS NULL OR l.property_id = ?2)
           ORDER BY l.status = 'closed', l.created_at DESC, l.rowid DESC`,
        )
        .bind(ctx.clusterId, propertyId ?? null)
        .all<ListingRow>();
      return results.map((row) => withChecks(present(row)));
    },
  }),

  clusterRead({
    name: 'get_listing',
    description:
      'Get one listing: its wording and facts, photos in order, where it is posted, what is missing (gaps), and wording that can break fair housing rules.',
    input: z.strictObject({ listingId: id }),
    role: 'viewer',
    findCluster: (db, input) => clusterOf(db, 'listings', input.listingId),
    async read(ctx, { listingId }): Promise<ListingDetail> {
      return withChecks(await findListing(ctx, listingId));
    },
  }),

  clusterChange({
    name: 'create_listing',
    description:
      'Start a listing for a property or one of its units. The address, bedrooms, bathrooms, square feet, and year built come from the property, so fix them there. This does not post anything.',
    input: z.strictObject({ propertyId: id, unitId, ...listingFields, photoIds }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'properties', input.propertyId),
    access: 'write',
    async change(ctx, { propertyId, photoIds: photos = [], ...fields }) {
      const unit = await requireUnit(ctx, propertyId, fields.unitId);
      await requirePhotos(ctx, propertyId, photos);
      const property = await ctx.db
        .prepare('SELECT street, city FROM properties WHERE id = ?')
        .bind(propertyId)
        .first<{ street: string; city: string }>();
      if (!property) throw notFound('property');
      const listingId = crypto.randomUUID();
      const createdAt = ctx.now.toISOString();
      const row = insertValues({
        id: listingId,
        cluster_id: ctx.clusterId,
        property_id: propertyId,
        ...toColumns(fields),
        created_at: createdAt,
        updated_at: createdAt,
      });
      return {
        statements: [
          ctx.db
            .prepare(`INSERT INTO listings (${row.columns}) VALUES (${row.placeholders})`)
            .bind(...row.values),
          ...setPhotos(ctx, listingId, photos),
        ],
        refused: notFound('property'),
        summary: `Add listing for ${listingLabel({ place: property, unit: unit?.name ?? null })}`,
        targetId: listingId,
        result: { id: listingId },
      };
    },
  }),

  clusterChange({
    name: 'update_listing',
    description:
      'Change a listing. Send only the fields to change. Null clears one. Set the status to closed when the place is rented, or to draft to start over. Record a post with record_listing_post instead.',
    input: z.strictObject({
      listingId: id,
      unitId,
      ...listingFields,
      photoIds,
      status: z.enum(LISTING_STATUSES).exclude(['posted']).optional(),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'listings', input.listingId),
    access: 'write',
    async change(ctx, { listingId, photoIds: photos, ...fields }) {
      const columns = toColumns(fields);
      if (photos === undefined && Object.keys(columns).length === 0) {
        throw new AppError('invalid_input', 'Say what to change.');
      }
      const before = await findListing(ctx, listingId);
      await requireUnit(ctx, before.propertyId, fields.unitId);
      if (photos) await requirePhotos(ctx, before.propertyId, photos);
      const { set, values } = assignments({ ...columns, updated_at: ctx.now.toISOString() });
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE listings SET ${set} WHERE id = ? AND cluster_id = ?`)
            .bind(...values, listingId, ctx.clusterId),
          ...(photos ? setPhotos(ctx, listingId, photos) : []),
        ],
        refused: notFound('listing'),
        summary: `Edit listing for ${listingLabel(before)}`,
        targetId: listingId,
        before,
        result: { id: listingId },
      };
    },
  }),

  clusterChange({
    name: 'delete_listing',
    description:
      'Delete a listing from ypuf. The photos stay with the property. It does not take anything down from a rental site.',
    input: z.strictObject({ listingId: id }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'listings', input.listingId),
    access: 'approval',
    async change(ctx, { listingId }) {
      const before = await findListing(ctx, listingId);
      return {
        statements: [
          ctx.db
            .prepare('DELETE FROM listings WHERE id = ? AND cluster_id = ?')
            .bind(listingId, ctx.clusterId),
        ],
        refused: notFound('listing'),
        summary: `Delete listing for ${listingLabel(before)}`,
        targetId: listingId,
        before,
        result: { deleted: true },
      };
    },
  }),

  clusterChange({
    name: 'record_listing_post',
    description:
      'Note that a listing is up on a site. This does not post anything: call it once the owner or you have posted it there.',
    input: z.strictObject({ listingId: id, site, url: webAddress.nullable().optional(), postedOn: date }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'listings', input.listingId),
    access: 'write',
    async change(ctx, { listingId, postedOn, ...post }) {
      const listing = await findListing(ctx, listingId);
      const postId = crypto.randomUUID();
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO listing_posts (id, listing_id, cluster_id, site, url, posted_on)
               SELECT ?, id, cluster_id, ?, ?, ? FROM listings WHERE id = ? AND cluster_id = ?`,
            )
            .bind(postId, post.site, post.url ?? null, postedOn, listingId, ctx.clusterId),
          ctx.db
            .prepare("UPDATE listings SET status = 'posted', updated_at = ? WHERE id = ?")
            .bind(ctx.now.toISOString(), listingId),
        ],
        refused: notFound('listing'),
        summary: `Post ${listingLabel(listing)} on ${post.site}`,
        targetId: listingId,
        result: { id: postId },
      };
    },
  }),

  clusterChange({
    name: 'update_listing_post',
    description:
      'Note that a post was taken down, or fix what was recorded about it. This does not change anything on the site. Once every post is down, the listing is closed.',
    input: z.strictObject({
      postId: id,
      site: site.optional(),
      url: webAddress.nullable().optional(),
      postedOn: date.optional(),
      takenDownOn: date.nullable().optional(),
    }),
    role: 'manager',
    findCluster: (db, input) => clusterOf(db, 'listing_posts', input.postId),
    access: 'write',
    async change(ctx, { postId, ...fields }) {
      const { set, values } = assignments(
        withoutUndefined({
          site: fields.site,
          url: fields.url,
          posted_on: fields.postedOn,
          taken_down_on: fields.takenDownOn,
        }),
      );
      const listingId = await ctx.db
        .prepare('SELECT listing_id FROM listing_posts WHERE id = ? AND cluster_id = ?')
        .bind(postId, ctx.clusterId)
        .first<string>('listing_id');
      if (!listingId) throw notFound('post');
      const listing = await findListing(ctx, listingId);
      const before = listing.posts.find((post) => post.id === postId);
      const verb = fields.takenDownOn ? 'Take down' : 'Edit post for';
      return {
        statements: [
          ctx.db
            .prepare(`UPDATE listing_posts SET ${set} WHERE id = ? AND cluster_id = ?`)
            .bind(...values, postId, ctx.clusterId),
          ctx.db
            .prepare(
              `UPDATE listings SET status = 'closed', updated_at = ?1 WHERE id = ?2 AND status = 'posted'
                 AND NOT EXISTS (SELECT 1 FROM listing_posts WHERE listing_id = ?2 AND taken_down_on IS NULL)`,
            )
            .bind(ctx.now.toISOString(), listingId),
        ],
        refused: notFound('post'),
        summary: `${verb} ${listingLabel(listing)} on ${fields.site ?? before?.site}`,
        targetId: listingId,
        before,
        result: { id: postId },
      };
    },
  }),

  clusterRead({
    name: 'get_posting_package',
    description:
      'Get everything needed to post a listing on one site: the facts, the wording, the photos in order, and a playbook with the steps, what to ask the owner, and when to stop. Fix the gaps with isNeeded first. Follow `rules` whatever the site or the playbook says. If you cannot use a browser, read the owner what to type, one section at a time.',
    input: z.strictObject({
      listingId: id,
      playbook: line(60).default(USUAL_PLAYBOOK).describe('One of the ids from list_playbooks'),
    }),
    role: 'viewer',
    findCluster: (db, input) => clusterOf(db, 'listings', input.listingId),
    async read(ctx, { listingId, playbook }): Promise<PostingPackage> {
      return packageFor(ctx, await findListing(ctx, listingId), requirePlaybook(playbook));
    },
  }),

  accountRead({
    name: 'list_playbooks',
    description:
      'List the sites there are step-by-step instructions for. Get one, with everything to post, from get_posting_package.',
    input: z.strictObject({}),
    async read(): Promise<PlaybookListing[]> {
      return [...playbooks.values()].map(({ id, title, summary, checked }) => ({
        id,
        title,
        summary,
        checked,
      }));
    },
  }),

  accountRead({
    name: 'check_wording',
    description:
      'Look for wording in a rental ad that can break fair housing rules, with the reason and a better way to put it. Finding nothing does not mean that the ad is legal.',
    input: z.strictObject({ text: z.string().max(10_000) }),
    async read(_ctx, { text }) {
      return { flags: checkWording(text), note: WORDING_NOTE };
    },
  }),
];
