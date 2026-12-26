import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import {
  type AboutGroup,
  type AdTerms,
  APPLICANT_CONSENT_VERSION,
  APPLICATION_LINK_DAYS,
  type ApplicationStatus,
  answerBy,
  applicantNames,
  HOW_LONG,
  type HomeRules,
  MOST_ADULTS,
  MOST_PEOPLE,
  type MyApplication,
  type PublicAd,
  type ScannedSign,
} from '../shared/applying.ts';
import { placeWords, unitWords } from '../shared/buildings.ts';
import { longDate, MS_PER_DAY, MS_PER_HOUR } from '../shared/dates.ts';
import type { House } from '../shared/house.ts';
import { firstNamesOf } from '../shared/letters.ts';
import { listingAddress } from '../shared/listings.ts';
import { appliedPaper } from '../shared/papers/applied.ts';
import type { Paper } from '../shared/papers/paper.ts';
import type { Listing } from '../shared/records.ts';
import { t, writeIn } from '../shared/translate.ts';
import { type AccountContext, APPLICANT_NAME, type EmailMessage } from './context.ts';
import { letter } from './email.ts';
import { AppError, notFound } from './errors.ts';
import { FileContent, hashToken, type StoredFile } from './files.ts';
import { inLanguage, languageOfAccount } from './language.ts';
import { date, line, price } from './operations/fields.ts';
import { type ListingRow, presentListing, SELECT_LISTING } from './operations/listings.ts';
import { insertMany, type Row } from './operations/sql.ts';
import { applyChange } from './run.ts';
import type { Origin } from './signing.ts';

type Base = Omit<AccountContext, 'actor'>;

const MOST_AN_HOUR = 10;
const MOST_A_DAY = 25;
/** Somebody can still sue over a no after 2 years, 42 USC 3613(a). Until then, both sides may need what was said. */
const YEARS_KEPT = 2;
/** The same answer for a code that never existed and an ad that isn't up, so that nobody learns that a home is empty. */
const notForRent = () => new AppError('not_found', 'This home isn’t for rent right now.');

const noSuchLink = () =>
  new AppError('not_found', 'This link doesn’t work anymore. Ask the person you applied to instead.');

const words = (max: number) => z.string().trim().min(1).max(max);
const maybe = <Type extends z.ZodType>(type: Type) => type.nullable();
const notNegative = price.refine((value) => !value.startsWith('-'), 'Must not be negative');

const About = z.strictObject({
  address: line(200),
  livedThere: z.enum(HOW_LONG),
  rentNow: maybe(notNegative),
  landlord: maybe(line(200)),
  leaving: maybe(line(300)),
  before: maybe(z.strictObject({ address: line(200), landlord: maybe(line(200)) })),
  income: notNegative,
  incomeFrom: words(500),
  more: maybe(words(2000)),
});

const Part = z.strictObject({
  name: line(100),
  email: z.email().max(200),
  phone: line(40),
  about: About,
  /** Typed under the words that they agree to. */
  signature: line(100),
  consentVersion: z.literal(APPLICANT_CONSENT_VERSION),
});

/** Made by their own browser, so that sending it twice over a bad connection still makes one application. */
const ownToken = z.string().regex(/^[\w-]{22,64}$/);

const Seen = z.strictObject({
  address: z.string(),
  landlord: z.string(),
  fee: z.string(),
  income: z.string(),
  rentalHistory: z.string(),
  credit: z.string(),
  criminal: z.string(),
  rent: z.string(),
  deposit: maybe(z.string()),
}) satisfies z.ZodType<AdTerms>;

/** From somebody who applies together with whoever started it. */
const Other = z.strictObject({ token: ownToken, me: Part });

const Application = z.strictObject({
  token: ownToken,
  me: Part,
  /** The owner may change the ad while somebody types. */
  seen: Seen,
  group: z.strictObject({
    moveInOn: maybe(date),
    people: z.number().int().min(1).max(MOST_PEOPLE),
    pets: maybe(line(300)),
  }),
  others: z.array(line(100)).max(MOST_ADULTS - 1),
});

type Part = z.infer<typeof Part>;

const notFilledIn = () =>
  new AppError(
    'invalid_input',
    'Something is missing or too long. Look over what you wrote, then send it again.',
  );

function parse<Shape extends z.ZodType>(shape: Shape, body: unknown): z.infer<Shape> {
  const parsed = shape.safeParse(body);
  if (!parsed.success) throw notFilledIn();
  return parsed.data;
}

const publicAd = (listing: Listing & { rules: HomeRules }): PublicAd => {
  const { place, photos, rules } = listing;
  return {
    id: listing.id,
    unit: listing.unit,
    headline: listing.headline,
    description: listing.description,
    rent: listing.rent,
    deposit: listing.deposit,
    availableOn: listing.availableOn,
    isGuess: listing.isGuess,
    leaseMonths: listing.leaseMonths,
    pets: listing.pets,
    parking: listing.parking,
    laundry: listing.laundry,
    utilitiesIncluded: listing.utilitiesIncluded,
    otherFacts: listing.otherFacts,
    contact: listing.contact,
    place,
    photos: photos.map(({ id: photoId }) => ({ id: photoId })),
    rules,
  };
};

const hasRules = (listing: Listing): listing is Listing & { rules: HomeRules } => listing.rules !== null;

/** Every ad that is up where the sign stands. */
async function openAds(base: Base, code: string): Promise<(Listing & { rules: HomeRules })[]> {
  const { results } = await base.db
    .prepare(
      `${SELECT_LISTING} JOIN yard_signs s ON s.property_id = l.property_id
       WHERE s.code = ? AND l.is_open = 1 ORDER BY u.position, l.created_at`,
    )
    .bind(code.toLowerCase())
    .all<ListingRow>();
  return results.map((row) => presentListing(base, row)).filter(hasRules);
}

export async function readSign(base: Base, code: string): Promise<ScannedSign> {
  const ads = await openAds(base, code);
  const [first] = ads;
  if (!first) throw notForRent();
  const home = await base.db
    .prepare('SELECT id, kind, building, house_json AS houseJson FROM properties WHERE id = ?')
    .bind(first.propertyId)
    .first<Omit<ScannedSign['home'], 'house'> & { houseJson: string | null }>();
  if (!home) throw notForRent();
  const { houseJson, ...rest } = home;
  return {
    state: first.place.state,
    zip: first.place.zip,
    home: { ...rest, house: houseJson === null ? null : (JSON.parse(houseJson) as House) },
    ads: ads.map(publicAd),
  };
}

/** A photo in one of the ads, and no other one. */
export async function readSignPhoto(base: Base, code: string, photoId: string): Promise<FileContent> {
  const photo = (await openAds(base, code)).flatMap(({ photos }) => photos).find((one) => one.id === photoId);
  const body = photo ? await base.files.get(photo.id) : null;
  if (!photo || !body) throw notFound('photo');
  const contentType = photo.contentType as StoredFile['contentType'];
  return new FileContent({ id: photo.id, name: 'Photo', contentType, sizeBytes: photo.sizeBytes }, body);
}

interface ApplicantRow {
  id: string;
  position: number;
  name: string;
  email: string | null;
  tokenHash: string | null;
  signedAt: string | null;
  typedName: string | null;
  paperJson: string | null;
}

interface ApplicationRow {
  id: string;
  clusterId: string;
  listingId: string;
  status: ApplicationStatus;
  termsJson: string;
  moveInOn: string | null;
  people: number;
  pets: string | null;
  createdAt: string;
  finishedAt: string | null;
  isOpen: number;
  contact: string | null;
  state: string;
  zip: string;
  place: string;
  unit: string | null;
  senderId: string | null;
  senderName: string | null;
  senderEmail: string | null;
}

interface Loaded {
  application: ApplicationRow;
  applicants: ApplicantRow[];
}

/** Whoever looks after the property, or an admin once that person has left. */
const LANDLORD = `
  (SELECT user_id FROM memberships WHERE cluster_id = p.cluster_id AND role IN ('manager', 'admin')
   ORDER BY user_id = p.account_id DESC, role = 'admin' DESC, created_at LIMIT 1)`;

async function load(db: D1Database, applicationId: string): Promise<Loaded> {
  const [found, people] = await db.batch<unknown>([
    db
      .prepare(
        `SELECT a.id, a.cluster_id AS clusterId, a.listing_id AS listingId, a.status, a.terms_json AS termsJson,
                a.move_in_on AS moveInOn, a.people, a.pets, a.created_at AS createdAt, a.finished_at AS finishedAt,
                l.is_open = 1 AND l.round = a.round AS isOpen, l.contact, p.state, p.zip, COALESCE(p.nickname, p.street) AS place,
                un.name AS unit, u.id AS senderId, NULLIF(u.name, '') AS senderName, u.email AS senderEmail
         FROM applications a JOIN listings l ON l.id = a.listing_id JOIN properties p ON p.id = l.property_id
           LEFT JOIN units un ON un.id = l.unit_id LEFT JOIN "user" u ON u.id = ${LANDLORD}
         WHERE a.id = ?`,
      )
      .bind(applicationId),
    db
      .prepare(
        `SELECT id, position, name, email, token_hash AS tokenHash, signed_at AS signedAt, typed_name AS typedName,
                paper_json AS paperJson
         FROM applicants WHERE application_id = ? ORDER BY position`,
      )
      .bind(applicationId),
  ]);
  const application = found?.results[0] as ApplicationRow | undefined;
  if (!application) throw noSuchLink();
  return { application, applicants: (people?.results ?? []) as ApplicantRow[] };
}

async function findByToken({ db }: Pick<Base, 'db'>, token: string): Promise<string | null> {
  return db
    .prepare('SELECT application_id FROM applicants WHERE token_hash = ?')
    .bind(await hashToken(token))
    .first<string>('application_id');
}

async function loadByToken(base: Base, token: string): Promise<Loaded & { me: ApplicantRow }> {
  const applicationId = await findByToken(base, token);
  if (applicationId === null) throw noSuchLink();
  const loaded = await load(base.db, applicationId);
  const hash = await hashToken(token);
  const me = loaded.applicants.find(({ tokenHash }) => tokenHash === hash);
  const isOver =
    Date.parse(loaded.application.createdAt) + APPLICATION_LINK_DAYS * MS_PER_DAY <= base.now.getTime();
  if (!me || isOver) throw noSuchLink();
  return { ...loaded, me };
}

/**
 * The link for one of the others, worked out from the first one's own. So the first can always pass it on again, and
 * ypuf still stores no link.
 */
async function tokenForOther(token: string, applicantId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${token} ${applicantId}`));
  return Buffer.from(digest).subarray(0, 16).toString('base64url');
}

const linkTo = ({ settings }: Pick<Base, 'settings'>, token: string): string =>
  new URL(`/application/${token}`, settings.appUrl).toString();

const groupOf = ({ moveInOn, people, pets }: ApplicationRow): AboutGroup => ({ moveInOn, people, pets });
const termsOf = ({ termsJson }: ApplicationRow): AdTerms => JSON.parse(termsJson) as AdTerms;

export async function readMyApplication(base: Base, token: string): Promise<MyApplication> {
  const { application, applicants, me } = await loadByToken(base, token);
  const { status, isOpen, state, zip, contact, finishedAt } = application;
  const others = await Promise.all(
    applicants
      .filter((one) => one.id !== me.id)
      .map(async (one) => {
        const isDone = one.signedAt !== null;
        const canPassOn = me.position === 0 && !isDone && one.tokenHash !== null;
        const link = canPassOn ? linkTo(base, await tokenForOther(token, one.id)) : null;
        return { name: one.name, isDone, link };
      }),
  );
  return {
    terms: termsOf(application),
    state,
    zip,
    contact,
    status,
    isOpen: isOpen === 1,
    me: {
      name: me.name,
      signedAt: me.signedAt,
      typedName: me.typedName,
      paper: me.paperJson === null ? null : (JSON.parse(me.paperJson) as Paper),
    },
    others,
    group: groupOf(application),
    answerBy: finishedAt === null ? null : answerBy(finishedAt),
  };
}

const same = (one: string, other: string): boolean => one.trim().toLowerCase() === other.trim().toLowerCase();

const actingFor = (base: Base, userId: string): AccountContext => ({
  ...base,
  actor: { userId, agentName: APPLICANT_NAME, canWrite: true },
});

const signedColumns = (
  { name, email, phone, about, signature, consentVersion }: Part,
  paper: Paper,
  { ip, browser }: Origin,
  now: Date,
): Row => ({
  name,
  email,
  phone,
  about_json: JSON.stringify(about),
  paper_json: JSON.stringify(paper),
  signed_at: now.toISOString(),
  typed_name: signature,
  consent_version: consentVersion,
  ip,
  browser,
});

const placeOf = ({ place, unit }: { place: string; unit: string | null }): string =>
  unit === null ? place : `${place}, ${unitWords(unit)}`;

async function landlordOf(db: D1Database, listingId: string): Promise<string> {
  const userId = await db
    .prepare(
      `SELECT ${LANDLORD} AS userId FROM listings l JOIN properties p ON p.id = l.property_id WHERE l.id = ?`,
    )
    .bind(listingId)
    .first<string>('userId');
  if (userId === null) throw notForRent();
  return userId;
}

/** From somebody who isn't signed in. All they have is the code on the sign. */
export async function applyFor(
  base: Base,
  code: string,
  listingId: string,
  body: unknown,
  origin: Origin,
): Promise<MyApplication> {
  const { token, me, seen, group, others } = parse(Application, body);
  // Their first try went through, and only the answer got lost on the way.
  if ((await findByToken(base, token)) !== null) return readMyApplication(base, token);
  const ad = (await openAds(base, code)).find((one) => one.id === listingId);
  if (!ad || ad.rent === null) throw notForRent();
  const terms: AdTerms = { ...ad.rules, address: listingAddress(ad), rent: ad.rent, deposit: ad.deposit };
  if (!isDeepStrictEqual(seen, terms)) throw adChanged();
  const everyone = [me.name, ...others];
  if (new Set(everyone.map((name) => name.toLowerCase())).size < everyone.length) {
    throw new AppError(
      'invalid_input',
      'Two of you have the same name. Add a middle name or “Jr.” to one of them.',
    );
  }
  if (group.people < everyone.length) {
    throw new AppError(
      'invalid_input',
      'Count everyone who would live there, with yourself and the children.',
    );
  }
  const { db, now } = base;
  const applicationId = crypto.randomUUID();
  const createdAt = now.toISOString();
  const ago = (hours: number) => new Date(now.getTime() - hours * MS_PER_HOUR).toISOString();
  const paper = appliedPaper({ terms, me, group, others });
  const belongsTo = { application_id: applicationId, cluster_id: ad.clusterId };
  const rows: Row[] = [
    {
      id: crypto.randomUUID(),
      ...belongsTo,
      position: 0,
      token_hash: await hashToken(token),
      ...signedColumns(me, paper, origin, now),
    },
    ...(await Promise.all(
      others.map(async (name, i) => {
        const applicantId = crypto.randomUUID();
        const tokenHash = await hashToken(await tokenForOther(token, applicantId));
        return { id: applicantId, ...belongsTo, position: i + 1, name, token_hash: tokenHash };
      }),
    )),
  ].map((row) => ({ checks_json: '{}', ...row }));
  await applyChange(
    actingFor(base, await landlordOf(db, listingId)),
    'apply',
    {
      statements: [
        db
          .prepare(
            `INSERT INTO applications (id, cluster_id, listing_id, round, terms_json, move_in_on, people, pets, created_at,
                                       finished_at)
             SELECT ?1, cluster_id, id, round, ?2, ?3, ?4, ?5, ?6, ?7 FROM listings
             WHERE id = ?8 AND is_open = 1
               AND (SELECT count(*) FROM applications WHERE listing_id = ?8 AND created_at > ?9) < ${MOST_AN_HOUR}
               AND (SELECT count(*) FROM applications WHERE listing_id = ?8 AND created_at > ?10) < ${MOST_A_DAY}`,
          )
          .bind(
            applicationId,
            JSON.stringify(terms),
            group.moveInOn,
            group.people,
            group.pets,
            createdAt,
            others.length === 0 ? createdAt : null,
            listingId,
            ago(1),
            ago(24),
          ),
        insertMany(
          db,
          'applicants',
          rows,
          "EXISTS (SELECT 1 FROM applications WHERE id = value ->> '$.application_id')",
        ),
      ],
      refused: new AppError(
        'limit_reached',
        'Many people are applying for this home right now. Wait an hour, then send it again.',
      ),
      summary: `Add an application for ${terms.address}`,
      targetId: applicationId,
      afterwards: () => tellEveryone(base, applicationId, { name: me.name, email: me.email, token }),
      result: null,
    },
    ad.clusterId,
  );
  return readMyApplication(base, token);
}

const adChanged = () =>
  new AppError(
    'conflict',
    'The ad changed while you were typing. Read again what it costs and how they choose, then send it.',
  );

const tooLate = () =>
  new AppError('conflict', 'This can’t be changed anymore. Reload the page to see where it stands.');

/**
 * One of the other adults, with the link that the first one passed on. The first one still has that link, so from here
 * on it takes another one to read what they wrote.
 */
export async function finishPart(
  base: Base,
  token: string,
  body: unknown,
  origin: Origin,
): Promise<MyApplication> {
  const { token: own, me: part } = parse(Other, body);
  if ((await findByToken(base, own)) !== null) return readMyApplication(base, own);
  const { application, applicants, me } = await loadByToken(base, token);
  if (application.senderId === null) throw noSuchLink();
  const others = applicants.filter(({ id: other }) => other !== me.id).map(({ name }) => name);
  if (others.some((name) => same(name, part.name))) {
    throw new AppError(
      'invalid_input',
      'Two of you have the same name. Add a middle name or “Jr.” to one of them.',
    );
  }
  const { db, now } = base;
  const paper = appliedPaper({ terms: termsOf(application), me: part, group: null, others });
  const row = { ...signedColumns(part, paper, origin, now), token_hash: await hashToken(own) };
  const columns = Object.keys(row);
  await applyChange(
    actingFor(base, application.senderId),
    'apply',
    {
      statements: [
        db
          .prepare(
            `UPDATE applicants SET ${columns.map((column) => `${column} = ?`).join(', ')}
             WHERE id = ? AND signed_at IS NULL AND EXISTS (
               SELECT 1 FROM applications a JOIN listings l ON l.id = a.listing_id
               WHERE a.id = application_id AND a.status = 'waiting' AND l.is_open = 1 AND l.round = a.round)`,
          )
          .bind(...Object.values(row), me.id),
        db
          .prepare(
            `UPDATE applications SET finished_at = ?1 WHERE id = ?2 AND finished_at IS NULL
               AND NOT EXISTS (SELECT 1 FROM applicants WHERE application_id = ?2 AND signed_at IS NULL)`,
          )
          .bind(now.toISOString(), application.id),
      ],
      refused: tooLate(),
      summary: `Add to an application for ${termsOf(application).address}`,
      targetId: application.id,
      afterwards: () =>
        tellEveryone(base, application.id, { name: part.name, email: part.email, token: own }),
      result: null,
    },
    application.clusterId,
  );
  return readMyApplication(base, own);
}

/** For all of them, because the others can't afford it alone or don't want to. */
export async function takeBackApplication(base: Base, token: string): Promise<MyApplication> {
  const { application } = await loadByToken(base, token);
  if (application.senderId === null) throw noSuchLink();
  await applyChange(
    actingFor(base, application.senderId),
    'apply',
    {
      statements: [
        base.db
          .prepare(
            "UPDATE applications SET status = 'taken_back', answered_at = ? WHERE id = ? AND status = 'waiting'",
          )
          .bind(base.now.toISOString(), application.id),
      ],
      refused: tooLate(),
      summary: `Take back an application for ${termsOf(application).address}`,
      targetId: application.id,
      result: null,
    },
    application.clusterId,
  );
  return readMyApplication(base, token);
}

/** What was sent counts whether or not an email about it goes out. */
async function quietly(send: Promise<void>): Promise<void> {
  try {
    await send;
  } catch (error) {
    console.error(
      'An email about an application did not go out',
      error instanceof Error ? error.name : 'unknown',
    );
  }
}

async function tellEveryone(
  base: Base,
  applicationId: string,
  person: { name: string; email: string; token: string },
): Promise<void> {
  const { application, applicants } = await load(base.db, applicationId);
  await quietly(base.sendEmail(thankYouEmail(base, application, person)));
  const { finishedAt, senderId, senderEmail } = application;
  if (finishedAt === null || senderId === null || senderEmail === null) return;
  const language = await languageOfAccount(base.db, senderId);
  const message = inLanguage(language, () => newApplicationEmail(base, application, applicants, senderEmail));
  await quietly(base.sendEmail(message));
}

/** Like every letter to a tenant, in English. */
const thankYouEmail = (
  base: Base,
  application: ApplicationRow,
  { name, email, token }: { name: string; email: string; token: string },
): EmailMessage =>
  writeIn(null, () => {
    const { address, landlord } = termsOf(application);
    const { finishedAt, senderName, senderEmail } = application;
    return {
      to: email,
      subject: `Your application for ${address}`,
      ...(senderName && { fromName: senderName }),
      ...(senderEmail && { replyTo: senderEmail }),
      ...letter(
        [
          `Hi ${firstNamesOf([{ name, email: null, phone: null }])},`,
          `${landlord} has your part of the application for ${address}. ${
            finishedAt === null
              ? 'It counts once everyone who applies with you has done theirs.'
              : `You get an answer by ${longDate(answerBy(finishedAt))}.`
          }`,
        ],
        { url: linkTo(base, token), label: 'See it, or take it back' },
        [
          'The link is only for you, so please don’t pass it on. If you have a question, just reply to this email.',
        ],
      ),
    };
  });

function newApplicationEmail(
  { settings }: Base,
  application: ApplicationRow,
  applicants: ApplicantRow[],
  to: string,
): EmailMessage {
  const names = applicantNames(applicants);
  const place = placeWords(placeOf(application));
  return {
    to,
    subject: t`${names} applied for ${place}`,
    ...letter(
      [
        t`${names} applied for ${place}.`,
        t`Answer by ${longDate(answerBy(application.finishedAt ?? application.createdAt))}. After that, the law takes it as a no.`,
      ],
      { url: new URL(`/applications/${application.id}`, settings.appUrl).toString(), label: t`Read it` },
    ),
  };
}

/**
 * What stays behind when an application goes: an AI's request to answer it, with the reason and what a report said, and
 * the copies that undo keeps of whatever an AI ticked off.
 */
export const forgetWhatIsLeft = (db: D1Database): D1PreparedStatement[] => [
  db.prepare(
    `DELETE FROM approvals WHERE operation = 'answer_application'
       AND NOT EXISTS (SELECT 1 FROM applications WHERE id = input_json ->> 'applicationId')`,
  ),
  db.prepare(
    `DELETE FROM row_changes WHERE table_name = 'applicants' AND NOT EXISTS (
       SELECT 1 FROM applications WHERE id = COALESCE(old_json, new_json) ->> 'application_id')`,
  ),
];

/** Every hour. After that long, nobody needs what somebody once wrote about their income. */
export async function forgetOldApplications(db: D1Database, now: Date): Promise<void> {
  const before = new Date(now);
  before.setUTCFullYear(before.getUTCFullYear() - YEARS_KEPT);
  await db.batch([
    db
      .prepare('DELETE FROM applications WHERE COALESCE(answered_at, finished_at, created_at) < ?')
      .bind(before.toISOString()),
    ...forgetWhatIsLeft(db),
  ]);
}
