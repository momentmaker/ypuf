import { z } from 'zod';
import { type Building, unitWords } from '../../shared/buildings.ts';
import { EQUIPMENT_KINDS, type EquipmentKind } from '../../shared/equipment.ts';
import { fromCents } from '../../shared/money.ts';
import {
  answersForAll,
  NOT_A_LAWYER,
  PAPER_TERMS_VERSION,
  PAPERS,
  problemsWith,
  questionsFor,
  writePaper,
} from '../../shared/papers/index.ts';
import { type Answers, PAPER_IDS, type PaperFacts, type PaperId } from '../../shared/papers/paper.ts';
import type { PaperShelf, WrittenPaper } from '../../shared/papers/shelf.ts';
import type { AccountContext, ClusterContext } from '../context.ts';
import { AppError, notFound } from '../errors.ts';
import { accountChange, accountRead, clusterChange, clusterRead } from '../operation.ts';
import { date, id } from './fields.ts';
import { dayFor, findLease, type LeaseRow, senderOf, standing, tenantsOf } from './leases.ts';

const MOST_ANSWERS = 60;
const LONGEST_ANSWER = 4000;
const STATE = 'TX';

const APPLIANCES = [
  'refrigerator',
  'range',
  'dishwasher',
  'microwave',
  'disposal',
  'washer',
  'dryer',
] as const satisfies EquipmentKind[];

const SMALL_BUILDINGS: Building[] = ['house', 'manufactured', 'duplex', 'triplex', 'fourplex'];

/** A condo or a townhouse can be one of many in the same building, and nobody told ypuf. */
function isSmall({ building, unitCount }: PlaceRow): boolean | null {
  if (unitCount > 4 || building === 'apartments') return false;
  return building !== null && SMALL_BUILDINGS.includes(building) ? true : null;
}

export const agreedOn = async ({ db, actor }: AccountContext): Promise<string | null> => {
  const agreedAt = await db
    .prepare('SELECT agreed_at FROM paper_agreements WHERE user_id = ? AND version = ?')
    .bind(actor.userId, PAPER_TERMS_VERSION)
    .first<string>('agreed_at');
  return agreedAt?.slice(0, 10) ?? null;
};

export async function requireAgreement(ctx: AccountContext): Promise<void> {
  if ((await agreedOn(ctx)) !== null) return;
  throw new AppError(
    'conflict',
    'First read what these papers are and aren’t, under Papers on the ypuf website, and say yes there.',
  );
}

interface PlaceRow {
  id: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  unit: string | null;
  yearBuilt: number | null;
  unitCount: number;
  building: Building | null;
  bedrooms: number | null;
  bathrooms: number | null;
}

/** The rooms are the unit's own when it's about one. */
async function findPlace(
  { db, clusterId }: ClusterContext,
  propertyId: string,
  unitId: string | null,
): Promise<PlaceRow> {
  const row = await db
    .prepare(
      `SELECT p.id, p.street, p.city, p.state, p.zip, u.name AS unit, p.year_built AS yearBuilt, p.building,
              max(1, (SELECT count(*) FROM units WHERE property_id = p.id)) AS unitCount,
              CASE WHEN u.id IS NULL THEN p.bedrooms ELSE u.bedrooms END AS bedrooms,
              CASE WHEN u.id IS NULL THEN p.bathrooms ELSE u.bathrooms END AS bathrooms
       FROM properties p LEFT JOIN units u ON u.id = ?3 AND u.property_id = p.id
       WHERE p.id = ?1 AND p.cluster_id = ?2`,
    )
    .bind(propertyId, clusterId, unitId)
    .first<PlaceRow>();
  if (!row) throw notFound('property');
  return row;
}

async function ownersOf({ db }: ClusterContext, propertyId: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT o.name FROM property_owners po JOIN owners o ON o.id = po.owner_id
       WHERE po.property_id = ? ORDER BY po.share_basis_points DESC, o.name`,
    )
    .bind(propertyId)
    .all<{ name: string }>();
  return results.map(({ name }) => name);
}

/** What the house book has for exactly this rental, and that a tenant would call part of it. */
async function appliancesIn(
  { db }: ClusterContext,
  propertyId: string,
  unitId: string | null,
): Promise<string[]> {
  const { results } = await db
    .prepare('SELECT DISTINCT kind FROM equipment WHERE property_id = ? AND unit_id IS ?')
    .bind(propertyId, unitId)
    .all<{ kind: EquipmentKind }>();
  const kinds = results.map(({ kind }) => kind);
  return APPLIANCES.filter((kind) => kinds.includes(kind)).map((kind) =>
    EQUIPMENT_KINDS[kind].label.toLowerCase(),
  );
}

/** In the order somebody walked through them. */
async function roomsOf({ db }: ClusterContext, leaseId: string): Promise<PaperFacts['rooms']> {
  const { results } = await db
    .prepare(
      `SELECT room, COALESCE(max(CASE WHEN moment = 'in' THEN note END), '') AS "in",
              COALESCE(max(CASE WHEN moment = 'out' THEN note END), '') AS "out"
       FROM condition_notes WHERE lease_id = ? GROUP BY room ORDER BY min(rowid)`,
    )
    .bind(leaseId)
    .all<PaperFacts['rooms'][number]>();
  return results;
}

/**
 * Rent alone, because a notice about late rent can't ask for fees. What they paid counts for the rent first here, and not
 * for whatever is oldest, or a fee would look like rent. Rent that is due today isn't late yet.
 */
function unpaidRent(lease: LeaseRow, day: string): { unpaidRent: string; unpaidSince: string | null } {
  const { owed } = standing(lease, day);
  let paid = owed.reduce((sum, { paidCents }) => sum + paidCents, 0);
  const open = owed.flatMap(({ kind, on, cents }) => {
    if (kind !== 'rent' || on >= day) return [];
    const covered = Math.min(paid, cents);
    paid -= covered;
    return covered < cents ? [{ on, cents: cents - covered }] : [];
  });
  return {
    unpaidRent: fromCents(open.reduce((sum, { cents }) => sum + cents, 0)),
    unpaidSince: open[0]?.on ?? null,
  };
}

const NOTHING_KNOWN: PaperFacts = {
  today: '',
  landlords: [],
  owners: [],
  landlordEmail: '',
  address: '',
  yearBuilt: null,
  unitCount: 1,
  isSmallBuilding: null,
  bedrooms: null,
  bathrooms: null,
  tenants: [],
  lease: null,
  saved: {},
  appliances: [],
  rooms: [],
};

interface About {
  leaseId?: string | undefined;
  propertyId?: string | undefined;
  unitId?: string | undefined;
}

async function savedAnswers({ db, clusterId }: ClusterContext, paper: PaperId): Promise<Answers> {
  const saved = await db
    .prepare('SELECT answers_json FROM usual_answers WHERE cluster_id = ? AND paper = ?')
    .bind(clusterId, paper)
    .first<string>('answers_json');
  return saved === null ? {} : (JSON.parse(saved) as Answers);
}

export async function factsAbout(
  ctx: ClusterContext,
  /** Null for the owner's own, which works in any state. */
  paper: PaperId | null,
  about: About,
  today: string,
): Promise<PaperFacts> {
  const [saved, me, account] = await Promise.all([
    paper === null ? {} : savedAnswers(ctx, paper),
    senderOf(ctx),
    ctx.db.prepare('SELECT email FROM "user" WHERE id = ?').bind(ctx.actor.userId).first<string>('email'),
  ]);
  const blank: PaperFacts = {
    ...NOTHING_KNOWN,
    today,
    landlords: [me],
    landlordEmail: account ?? '',
    saved,
  };
  const lease = about.leaseId === undefined ? null : await findLease(ctx, about.leaseId);
  const propertyId = lease?.propertyId ?? about.propertyId;
  if (propertyId === undefined) return blank;
  const place = await findPlace(ctx, propertyId, lease ? lease.unitId : (about.unitId ?? null));
  if (paper !== null && place.state !== STATE) {
    throw new AppError(
      'invalid_input',
      'These papers are written for Texas. For a rental in another state, use your own.',
    );
  }
  const unitId = lease ? lease.unitId : (about.unitId ?? null);
  const [owners, appliances, rooms] = await Promise.all([
    ownersOf(ctx, propertyId),
    appliancesIn(ctx, propertyId, unitId),
    lease ? roomsOf(ctx, lease.id) : [],
  ]);
  return {
    ...blank,
    landlords: owners.length > 0 ? owners : [me],
    owners,
    address: `${[place.street, ...(place.unit === null ? [] : [unitWords(place.unit)]), place.city].join(', ')}, ${place.state} ${place.zip}`,
    yearBuilt: place.yearBuilt,
    unitCount: place.unitCount,
    isSmallBuilding: isSmall(place),
    bedrooms: place.bedrooms,
    bathrooms: place.bathrooms,
    tenants: lease ? tenantsOf(lease) : [],
    lease: lease && {
      startsOn: lease.startsOn,
      endsOn: lease.endsOn,
      rent: fromCents(lease.rentCents),
      dueDay: lease.dueDay,
      graceDays: lease.graceDays,
      deposit: fromCents(lease.depositCents),
      ...unpaidRent(lease, today),
    },
    appliances,
    rooms,
  };
}

export const answers = z
  .record(z.string().max(40), z.string().max(LONGEST_ANSWER))
  .refine((all) => Object.keys(all).length <= MOST_ANSWERS, 'Too many answers');

export const paperOperations = [
  accountRead({
    name: 'list_papers',
    description:
      'The papers that ypuf can fill in for a Texas rental. They include a lease, a renewal, and a notice to pay or vacate. They are templates and not legal advice, so tell the owner to have a lawyer read them.',
    input: z.strictObject({}),
    async read(ctx): Promise<PaperShelf> {
      return {
        agreedOn: await agreedOn(ctx),
        notice: NOT_A_LAWYER,
        papers: PAPER_IDS.map((paper) => ({
          id: paper,
          title: PAPERS[paper].title,
          about: PAPERS[paper].about,
        })),
      };
    },
  }),

  accountChange({
    name: 'agree_to_papers',
    description: 'Say that they read what the papers are and aren’t. Needed once, before the first one.',
    input: z.strictObject({ version: z.literal(PAPER_TERMS_VERSION) }),
    access: 'person',
    async change({ db, actor, now }, { version }) {
      return {
        statements: [
          db
            .prepare(
              `INSERT INTO paper_agreements (user_id, version, agreed_at) VALUES (?1, ?2, ?3)
               ON CONFLICT (user_id) DO UPDATE SET version = excluded.version, agreed_at = excluded.agreed_at`,
            )
            .bind(actor.userId, version, now.toISOString()),
        ],
        refused: notFound('account'),
        summary: 'Agree that the papers are templates and not legal advice',
        targetId: actor.userId,
        result: { agreedOn: now.toISOString().slice(0, 10) },
      };
    },
  }),

  clusterRead({
    name: 'write_paper',
    description:
      'Fill in one of the papers from what ypuf knows about a rental or a lease. It comes back with the questions it asks. Send answers by the id of a question to change them. Nothing is saved or sent. The owner prints it, and has a lawyer read it first. Never tell an owner that a paper is right for their case.',
    input: z.strictObject({
      clusterId: id,
      paper: z.enum(PAPER_IDS),
      leaseId: id.optional().describe('Fills in the tenants, the dates, and the rent, too'),
      propertyId: id.optional().describe('For a rental without a lease. Leave both out for an empty form.'),
      unitId: id.optional(),
      today: date.optional().describe("The person's own date. Leave out to use UTC."),
      answers: answers.optional(),
    }),
    role: 'viewer',
    findCluster: async (_, input) => input.clusterId,
    async read(ctx, { paper, today, answers: typed = {}, ...about }): Promise<WrittenPaper> {
      await requireAgreement(ctx);
      const facts = await factsAbout(ctx, paper, about, dayFor(ctx, today));
      const form = PAPERS[paper];
      return {
        facts,
        questions: questionsFor(paper, facts, typed),
        problems: problemsWith(paper, facts, typed),
        tips: form.tips,
        paper: writePaper(paper, facts, typed),
        notice: NOT_A_LAWYER,
      };
    },
  }),

  clusterChange({
    name: 'save_usual_answers',
    description:
      'Keep what the owner answers on every paper of a kind, so that the next one starts with it. Such as how rent is paid, or the pet rules. It replaces what was kept for that paper. write_paper marks the questions that this works for with isForAll. Leave the answers empty to forget them.',
    input: z.strictObject({ clusterId: id, paper: z.enum(PAPER_IDS), answers }),
    role: 'manager',
    findCluster: async (_, input) => input.clusterId,
    access: 'write',
    async change(ctx, { paper, answers: typed }) {
      const before = await savedAnswers(ctx, paper);
      const kept = answersForAll(paper, { ...NOTHING_KNOWN, saved: {} }, typed);
      return {
        statements: [
          ctx.db
            .prepare(
              `INSERT INTO usual_answers (cluster_id, paper, answers_json, updated_at) VALUES (?1, ?2, ?3, ?4)
               ON CONFLICT (cluster_id, paper)
               DO UPDATE SET answers_json = excluded.answers_json, updated_at = excluded.updated_at`,
            )
            .bind(ctx.clusterId, paper, JSON.stringify(kept), ctx.now.toISOString()),
        ],
        refused: notFound('cluster'),
        summary: `Save the usual answers for: ${PAPERS[paper].title}`,
        targetId: ctx.clusterId,
        before,
        result: { saved: kept },
      };
    },
  }),
];
