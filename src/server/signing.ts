import { z } from 'zod';
import { placeWords, unitWords } from '../shared/buildings.ts';
import { daysAfter, longDate, MS_PER_DAY } from '../shared/dates.ts';
import { dayOf } from '../shared/format.ts';
import { BOOKLET_TITLE, editionWords } from '../shared/lead.ts';
import { firstNamesOf } from '../shared/letters.ts';
import { toCents } from '../shared/money.ts';
import type { Mark } from '../shared/own-papers.ts';
import type { Block, Paper } from '../shared/papers/paper.ts';
import type { SignedAs } from '../shared/papers/pdf.ts';
import { photosIn } from '../shared/papers/walk.ts';
import type { Moment } from '../shared/records.ts';
import { HOME_TIME_ZONE } from '../shared/report.ts';
import {
  CONSENT_VERSION,
  hasEveryone,
  isTurnOf,
  MOST_NUMBERS,
  MOST_STROKES,
  type PaperToSign,
  type SignedPaper,
  type Signer,
  type SignerRole,
  type SigningDetail,
  type SigningStatus,
  type Strokes,
  walkMoment,
  withNotes,
} from '../shared/signing.ts';
import { t, writeIn } from '../shared/translate.ts';
import {
  type AccountContext,
  type ClusterContext,
  type EmailMessage,
  SIGNING_NAME,
  YPUF_NAME,
} from './context.ts';
import { letter } from './email.ts';
import { AppError, notFound } from './errors.ts';
import { FileContent, hashToken, keepFile, type StoredFile } from './files.ts';
import { inLanguage, languageOfAccount } from './language.ts';
import { date, line } from './operations/fields.ts';
import { leaseOperations } from './operations/leases.ts';
import { applyChange, runOperation } from './run.ts';
import { newToken } from './sticker.ts';

export type Base = Omit<AccountContext, 'actor'>;

/** How long a link still shows the paper after nobody can sign it anymore. */
const SIGNED_SHOWN_DAYS = 30;
/** How long ypuf keeps trying to email the signed PDF. */
const COPY_DAYS = 3;
const MS_PER_HOUR = MS_PER_DAY / 24;
const LONGEST_BROWSER = 200;

/** What a renewal changes in the records once everyone has signed. */
const Terms = z.strictObject({ startsOn: date, endsOn: date.nullable(), rent: z.string() });
export type RenewalTerms = z.infer<typeof Terms>;

const strokes = z
  .array(z.array(z.number().int().min(-50).max(1050)).min(2))
  .min(1)
  .max(MOST_STROKES)
  .refine((all) => all.reduce((sum, { length }) => sum + length, 0) <= MOST_NUMBERS, 'Too many points');

/** `strokes` is how they drew it. Leave it out when they only typed their name. */
export const signatureFields = {
  name: line(100),
  strokes: strokes.nullable().optional(),
  consentVersion: z.literal(CONSENT_VERSION),
};
const LONGEST_NOTE = 2000;
/** By link, a tenant can also write down what a walk-through misses. */
const Signature = z.strictObject({
  ...signatureFields,
  note: z.string().trim().max(LONGEST_NOTE).optional(),
  /** Where their deposit goes. Only when they moved out. */
  newAddress: line(300).optional(),
  /** Only when EPA's booklet went along. */
  hasOpenedBooklet: z.literal(true).optional(),
});
export type Signature = z.infer<typeof Signature>;

const Refusal = z.strictObject({ reason: z.string().trim().max(1000).optional() });

export interface SigningRow {
  id: string;
  clusterId: string;
  propertyId: string;
  leaseId: string | null;
  paper: SignedPaper;
  title: string;
  paperJson: string;
  termsJson: string | null;
  status: SigningStatus;
  createdAt: string;
  expiresAt: string;
  landlordsToldAt: string | null;
  doneAt: string | null;
  fileId: string | null;
  sentFileId: string | null;
  marksJson: string | null;
  booklet: string | null;
  isCopyDue: number;
  street: string;
  nickname: string | null;
  unit: string | null;
  state: string;
  zip: string;
  /** 1 when there is a deposit to send back. */
  owesDeposit: number;
  forwardingAddress: string | null;
  /** Whoever sent it, or another manager once they are gone. */
  senderId: string | null;
  senderName: string | null;
  senderEmail: string | null;
}

interface SignerRow {
  id: string;
  signingId: string;
  role: SignerRole;
  name: string;
  email: string | null;
  tokenHash: string | null;
  signedAt: string | null;
  typedName: string | null;
  strokesJson: string | null;
  ip: string | null;
  browser: string | null;
  declinedAt: string | null;
  reason: string | null;
  note: string | null;
  isCopyDue: number;
  askedAt: string | null;
  remindedAt: string | null;
  reminderHash: string | null;
  newAddress: string | null;
}

export const SELECT_SIGNING = `
  SELECT s.id, s.cluster_id AS clusterId, s.property_id AS propertyId, s.lease_id AS leaseId, s.paper, s.title,
         s.paper_json AS paperJson, s.terms_json AS termsJson, s.status,
         s.created_at AS createdAt, s.expires_at AS expiresAt, s.landlords_told_at AS landlordsToldAt,
         s.done_at AS doneAt, s.file_id AS fileId,
         s.sent_file_id AS sentFileId, s.marks_json AS marksJson, s.booklet, s.is_copy_due AS isCopyDue,
         p.street, p.nickname, un.name AS unit, p.state, p.zip,
         COALESCE(l.deposit_cents > 0 AND l.deposit_settled_on IS NULL, 0) AS owesDeposit,
         l.forwarding_address AS forwardingAddress,
         u.id AS senderId, NULLIF(u.name, '') AS senderName, u.email AS senderEmail
  FROM signings s JOIN properties p ON p.id = s.property_id LEFT JOIN leases l ON l.id = s.lease_id
    LEFT JOIN units un ON un.id = l.unit_id LEFT JOIN "user" u ON u.id = (
      SELECT user_id FROM memberships WHERE cluster_id = s.cluster_id AND role IN ('manager', 'admin')
      ORDER BY user_id = s.created_by DESC, role = 'admin' DESC, created_at LIMIT 1)`;

export const SELECT_SIGNER = `
  SELECT id, signing_id AS signingId, role, name, email, token_hash AS tokenHash, signed_at AS signedAt,
         typed_name AS typedName, strokes_json AS strokesJson, ip, browser, declined_at AS declinedAt, reason, note,
         is_copy_due AS isCopyDue, asked_at AS askedAt, reminded_at AS remindedAt, reminder_hash AS reminderHash,
         new_address AS newAddress
  FROM signers`;

export interface Loaded {
  signing: SigningRow;
  signers: SignerRow[];
}

const present = ({
  id,
  name,
  role,
  email,
  signedAt,
  typedName,
  strokesJson,
  declinedAt,
  reason,
  isCopyDue,
  askedAt,
  remindedAt,
  newAddress,
}: SignerRow): Signer => ({
  id,
  name,
  role,
  email,
  signedAt,
  typedName,
  strokes: strokesJson === null ? null : (JSON.parse(strokesJson) as Strokes),
  declinedAt,
  reason,
  isCopyDue: isCopyDue === 1,
  askedAt,
  remindedAt,
  newAddress,
});

const placeOf = ({ street, nickname, unit }: SigningRow): string =>
  unit === null ? (nickname ?? street) : `${nickname ?? street}, ${unitWords(unit)}`;

/** Null for a paper that ypuf wrote. */
const marksOf = ({ marksJson }: SigningRow): Mark[] | null =>
  marksJson === null ? null : (JSON.parse(marksJson) as Mark[]);

/** Word for word as it went out, with what the tenants added. */
const contentOf = ({ signing, signers }: Loaded): Paper =>
  withNotes(JSON.parse(signing.paperJson) as Paper, signers);

const walkOf = ({ paper }: SigningRow, { role }: SignerRow): Moment | null =>
  role === 'Tenant' ? walkMoment(paper) : null;

/** Landlords don't need it, because it's from them. */
const bookletOf = ({ booklet }: SigningRow, { role }: SignerRow): string | null =>
  role === 'Tenant' ? booklet : null;

export const presentSigning = ({ signing, signers }: Loaded): SigningDetail => ({
  id: signing.id,
  clusterId: signing.clusterId,
  propertyId: signing.propertyId,
  leaseId: signing.leaseId,
  paper: signing.paper,
  title: signing.title,
  place: placeOf(signing),
  status: signing.status,
  createdAt: signing.createdAt,
  expiresAt: signing.expiresAt,
  doneAt: signing.doneAt,
  fileId: signing.fileId,
  booklet: signing.booklet,
  signers: signers.map(present),
  content: contentOf({ signing, signers }),
  own: signing.sentFileId === null ? null : { fileId: signing.sentFileId, marks: marksOf(signing) ?? [] },
});

export async function loadSigning(db: D1Database, signingId: string): Promise<Loaded> {
  const [found, people] = await db.batch<unknown>([
    db.prepare(`${SELECT_SIGNING} WHERE s.id = ?`).bind(signingId),
    db.prepare(`${SELECT_SIGNER} WHERE signing_id = ? ORDER BY position`).bind(signingId),
  ]);
  const signing = found?.results[0] as SigningRow | undefined;
  if (!signing) throw notFound('paper');
  return { signing, signers: (people?.results ?? []) as SignerRow[] };
}

/** The same answer for a link that never existed and one that is over, so guessing teaches nothing. */
const noSuchLink = () =>
  new AppError('not_found', 'This link doesn’t work anymore. Ask the person who sent it for a new one.');

async function loadByLink({ db, now }: Base, token: string): Promise<Loaded & { me: SignerRow }> {
  const hash = await hashToken(token);
  const signingId = await db
    .prepare('SELECT signing_id FROM signers WHERE token_hash = ?1 OR reminder_hash = ?1')
    .bind(hash)
    .first<string>('signing_id');
  if (signingId === null) throw noSuchLink();
  const loaded = await loadSigning(db, signingId);
  const me = loaded.signers.find(({ tokenHash, reminderHash }) => [tokenHash, reminderHash].includes(hash));
  const isOver = expiryFrom(new Date(loaded.signing.expiresAt), SIGNED_SHOWN_DAYS) <= now.toISOString();
  if (!me || isOver || loaded.signing.status === 'taken_back') throw noSuchLink();
  return { ...loaded, me };
}

export async function readPaperToSign(base: Base, token: string): Promise<PaperToSign> {
  const { now } = base;
  const { signing, signers, me } = await loadByLink(base, token);
  const { title, status, expiresAt, state, zip, senderName, senderEmail } = signing;
  const isExpired = status === 'out' && expiresAt <= now.toISOString() && !hasEveryone(signers);
  return {
    title,
    content: contentOf({ signing, signers }),
    marks: marksOf(signing),
    status: isExpired ? 'expired' : status,
    from: senderName ?? senderEmail ?? '',
    contact: senderEmail ?? '',
    state,
    zip,
    expiresAt,
    me: { name: me.name, role: me.role, signedAt: me.signedAt },
    isMyTurn: status === 'out' && !isExpired && isTurnOf(me, signers),
    booklet: bookletOf(signing, me),
    walk: walkOf(signing, me),
    asksAddress: asksAddress({ signing, signers }, me),
    signers: signers.map(present).map(({ name, role, signedAt, typedName, strokes: drawn }) => ({
      name,
      role,
      signedAt,
      typedName,
      strokes: drawn,
    })),
  };
}

/** A photo on the paper, and no other one. It's there even when the owner deleted it in the meantime. */
export async function readPhotoOn(
  { files }: Pick<Base, 'files'>,
  { paperJson }: SigningRow,
  photoId: string,
): Promise<FileContent> {
  const isOnIt = photosIn(JSON.parse(paperJson) as Paper).includes(photoId);
  const photo = isOnIt ? await files.get(photoId) : null;
  if (!photo) throw notFound('photo');
  const contentType = (photo.httpMetadata?.contentType ?? 'image/jpeg') as StoredFile['contentType'];
  return new FileContent({ id: photoId, name: 'Photo', contentType, sizeBytes: photo.size }, photo);
}

export async function readPhotoToSign(base: Base, token: string, photoId: string): Promise<FileContent> {
  const { signing } = await loadByLink(base, token);
  return readPhotoOn(base, signing, photoId);
}

/** The owner's own PDF as it went out, for whoever got a link. */
export async function readSentPaper(base: Base, token: string): Promise<ReadableStream> {
  const { signing } = await loadByLink(base, token);
  const file = signing.sentFileId === null ? null : await base.files.get(signing.sentFileId);
  if (!file) throw notFound('paper');
  return file.body;
}

/** The signed PDF, for whoever signed it. */
export async function readSignedPaper(
  base: Base,
  token: string,
): Promise<{ body: ReadableStream; name: string }> {
  const { signing } = await loadByLink(base, token);
  const file = signing.fileId === null ? null : await base.files.get(signing.fileId);
  if (!file) throw notFound('paper');
  return { body: file.body, name: fileNameOf(signing) };
}

const fileNameOf = ({ title, street, doneAt }: Pick<SigningRow, 'title' | 'street' | 'doneAt'>): string =>
  `${title}, ${street}${doneAt === null ? '' : `, signed ${dayOf(doneAt, HOME_TIME_ZONE)}`}.pdf`;

/** Where a signature came from, as far as the internet tells. */
export interface Origin {
  ip: string | null;
  browser: string | null;
}

export const originOf = (headers: Headers): Origin => ({
  ip: headers.get('cf-connecting-ip'),
  browser:
    headers
      .get('user-agent')
      ?.replace(/[^ -~]/g, '')
      .slice(0, LONGEST_BROWSER) ?? null,
});

/** Such as "the lease renewal". What the owner calls their own PDF stays the way they wrote it. */
export const nameFor = ({ paper, title }: Pick<SigningRow, 'paper' | 'title'>): string =>
  paper === 'own' ? `“${title}”` : `the ${title.charAt(0).toLowerCase()}${title.slice(1)}`;

/** What came in through a link counts as done by nobody's AI, in the account of whoever sent it. */
export function actingFor(base: Base, { senderId }: SigningRow, name: string): AccountContext {
  if (senderId === null) throw noSuchLink();
  return { ...base, actor: { userId: senderId, agentName: name, canWrite: true } };
}

/** Finds out before someone signs, because afterwards the PDF could never be made. */
export async function requireDrawable({ drawPaper }: Pick<Base, 'drawPaper'>, name: string): Promise<void> {
  await drawPaper({ title: 'Signature', blocks: [{ kind: 'text', text: name }] }, []);
}

const tooLate = () =>
  new AppError('conflict', 'This can’t be signed right now. Reload the page to see where it stands.');

/** One statement, so that nobody signs twice, out of turn, or after it's over. */
export function signStatement(
  { db, now }: Pick<Base, 'db' | 'now'>,
  signerId: string,
  { name, strokes: drawn, consentVersion, note, newAddress }: Signature,
  { ip, browser }: Origin,
): D1PreparedStatement {
  const at = now.toISOString();
  return db
    .prepare(
      `UPDATE signers SET signed_at = ?1, typed_name = ?2, strokes_json = ?3, consent_version = ?4, ip = ?5, browser = ?6,
              note = ?8, new_address = ?9
       WHERE id = ?7 AND signed_at IS NULL AND declined_at IS NULL
         AND EXISTS (SELECT 1 FROM signings s WHERE s.id = signing_id AND s.status = 'out' AND s.expires_at > ?1)
         AND (role = 'Tenant' OR NOT EXISTS (
           SELECT 1 FROM signers other
           WHERE other.signing_id = signers.signing_id AND other.role = 'Tenant' AND other.signed_at IS NULL))`,
    )
    .bind(
      at,
      name,
      drawn ? JSON.stringify(drawn) : null,
      consentVersion,
      ip,
      browser,
      signerId,
      note || null,
      newAddress ?? null,
    );
}

/** Where the tenants want their deposit. With names when they don't go to the same place. Null when nobody said. */
function addressWords(signers: readonly SignerRow[]): string | null {
  const said = signers.filter(({ newAddress }) => newAddress !== null);
  const [first, ...others] = said;
  if (others.every(({ newAddress }) => newAddress === first?.newAddress)) return first?.newAddress ?? null;
  return said.map(({ name, newAddress }) => `${name}: ${newAddress}`).join('. ');
}

/** Each tenant gets asked, because they may not go to the same place. Nobody does once the owner typed an address. */
const asksAddress = ({ signing, signers }: Loaded, me: SignerRow): boolean =>
  walkOf(signing, me) === 'out' &&
  signing.owesDeposit === 1 &&
  [null, addressWords(signers)].includes(signing.forwardingAddress);

/** Puts what a tenant said in writing on the lease, unless the owner typed something else there. */
function addressStatement(
  { db, now }: Pick<Base, 'db' | 'now'>,
  { signing, signers }: Loaded,
  signerId: string,
  newAddress: string,
): D1PreparedStatement {
  const after = signers.map((one) => (one.id === signerId ? { ...one, newAddress } : one));
  return db
    .prepare(
      `UPDATE leases SET forwarding_address = ?1, updated_at = ?2
       WHERE id = ?3 AND forwarding_address IS ?5
         AND EXISTS (SELECT 1 FROM signers WHERE id = ?4 AND signed_at = ?2)`,
    )
    .bind(addressWords(after), now.toISOString(), signing.leaseId, signerId, addressWords(signers));
}

export async function signByLink(
  base: Base,
  token: string,
  body: unknown,
  origin: Origin,
): Promise<PaperToSign> {
  const parsed = Signature.safeParse(body);
  if (!parsed.success) throw new AppError('invalid_input', 'Type your name first, and tick the box.');
  const { signing, signers, me } = await loadByLink(base, token);
  if (!isTurnOf(me, signers)) throw tooLate();
  const { name, note, newAddress } = parsed.data;
  const walk = walkOf(signing, me);
  if ((note && walk === null) || (newAddress && walk !== 'out')) {
    throw new AppError('invalid_input', 'Nothing can be added to this paper. Say no to it, and why.');
  }
  if (bookletOf(signing, me) !== null && !parsed.data.hasOpenedBooklet) {
    throw new AppError('invalid_input', 'Open the booklet about lead first. It’s right above your name.');
  }
  await requireDrawable(base, `${name} ${note ?? ''}`);
  const change = {
    statements: [
      signStatement(base, me.id, parsed.data, origin),
      ...(newAddress ? [addressStatement(base, { signing, signers }, me.id, newAddress)] : []),
    ] as [D1PreparedStatement, ...D1PreparedStatement[]],
    refused: tooLate(),
    summary: `${me.name} signed ${nameFor(signing)}`,
    targetId: signing.id,
    afterwards: () => moveOn(base, signing.id),
    result: null,
  };
  await applyChange(actingFor(base, signing, SIGNING_NAME), 'sign_paper', change, signing.clusterId);
  return readPaperToSign(base, token);
}

export async function declineByLink(base: Base, token: string, body: unknown): Promise<PaperToSign> {
  const parsed = Refusal.safeParse(body);
  if (!parsed.success) throw new AppError('invalid_input', 'That’s too long. Write a little less.');
  const { signing, me } = await loadByLink(base, token);
  const at = base.now.toISOString();
  const reason = parsed.data.reason || null;
  const change = {
    statements: [
      base.db
        .prepare(
          `UPDATE signings SET status = 'declined' WHERE id = ?1 AND status = 'out' AND expires_at > ?2
             AND EXISTS (SELECT 1 FROM signers WHERE id = ?3 AND signed_at IS NULL)`,
        )
        .bind(signing.id, at, me.id),
      base.db
        .prepare('UPDATE signers SET declined_at = ?1, reason = ?2 WHERE id = ?3 AND signed_at IS NULL')
        .bind(at, reason, me.id),
    ] as [D1PreparedStatement, ...D1PreparedStatement[]],
    refused: tooLate(),
    summary: `${me.name} said no to ${nameFor(signing)}`,
    targetId: signing.id,
    afterwards: () => tellOwner(base, signing, (owner) => declinedEmail(base, owner, signing, me, reason)),
    result: null,
  };
  await applyChange(actingFor(base, signing, SIGNING_NAME), 'sign_paper', change, signing.clusterId);
  return readPaperToSign(base, token);
}

/** After each signature: the landlords' turn once every tenant has signed, and the end once everybody has. */
export async function moveOn(base: Base, signingId: string): Promise<void> {
  const loaded = await loadSigning(base.db, signingId);
  if (loaded.signing.status !== 'out') return;
  if (hasEveryone(loaded.signers)) return finish(base, loaded);
  const isLandlordsTurn = loaded.signers.some(
    (signer) => signer.role === 'Landlord' && isTurnOf(signer, loaded.signers),
  );
  if (!isLandlordsTurn) return;
  const told = await base.db
    .prepare('UPDATE signings SET landlords_told_at = ? WHERE id = ? AND landlords_told_at IS NULL')
    .bind(base.now.toISOString(), signingId)
    .run();
  if (told.meta.changes === 0) {
    const { landlordsToldAt } = loaded.signing;
    // Only the hourly try gets here so late. Two tenants who sign at the same time don't send two links.
    const isLate =
      landlordsToldAt !== null && base.now.getTime() - Date.parse(landlordsToldAt) >= MS_PER_HOUR;
    if (isLate) await askLandlords(base, loaded);
    return;
  }
  await askLandlords(base, loaded);
  const waiting = loaded.signers.filter(({ role, signedAt }) => role === 'Landlord' && signedAt === null);
  if (waiting.some(({ email }) => email === null)) {
    await tellOwner(base, loaded.signing, (owner) => yourTurnEmail(base, owner, loaded));
  }
}

/** The ones who sign by link and don't have one yet. */
async function askLandlords(base: Base, { signing, signers }: Loaded): Promise<void> {
  for (const signer of signers) {
    if (signer.role === 'Landlord' && signer.email !== null && signer.tokenHash === null) {
      await quietly(() => sendLink(base, signing, signer));
    }
  }
}

/** A signature counts whether or not an email about it goes out. */
export async function quietly(send: () => Promise<unknown>): Promise<boolean> {
  try {
    await send();
    return true;
  } catch (error) {
    console.error(
      'An email about a paper to sign did not go out',
      error instanceof Error ? error.name : 'unknown',
    );
    return false;
  }
}

async function tellOwner(
  base: Base,
  { senderId, senderEmail }: SigningRow,
  write: (owner: string) => EmailMessage,
): Promise<void> {
  if (senderId === null || senderEmail === null) return;
  const message = inLanguage(await languageOfAccount(base.db, senderId), () => write(senderEmail));
  await quietly(() => base.sendEmail(message));
}

export async function newLink({ settings }: Base): Promise<{ link: string; hash: string }> {
  const token = newToken();
  return { link: new URL(`/sign/${token}`, settings.appUrl).toString(), hash: await hashToken(token) };
}

/** Makes a new link, because only its hash is kept. The one before stops working, unless the email doesn't go out. */
export async function sendLink(
  base: Base,
  signing: SigningRow,
  signer: SignerRow,
  to = signer.email,
): Promise<string> {
  const { id, name, email, tokenHash, askedAt, remindedAt, reminderHash } = signer;
  const { link, hash } = await newLink(base);
  const replaced = await base.db
    .prepare(
      `UPDATE signers SET token_hash = ?1, email = ?2, asked_at = ?3, reminder_hash = NULL,
              reminded_at = CASE WHEN email = ?2 THEN reminded_at END
       WHERE id = ?4 AND signed_at IS NULL AND token_hash IS ?5`,
    )
    .bind(hash, to, base.now.toISOString(), id, tokenHash)
    .run();
  if (replaced.meta.changes === 0) {
    throw new AppError('conflict', 'This changed just now. Reload the page to see where it stands.');
  }
  try {
    if (to !== null) {
      const booklet = await bookletFile(base, bookletOf(signing, signer));
      await base.sendEmail(askEmail(signing, { name, email: to }, link, booklet));
    }
  } catch (error) {
    await base.db
      .prepare(
        `UPDATE signers SET token_hash = ?, email = ?, asked_at = ?, reminded_at = ?, reminder_hash = ?
         WHERE id = ? AND token_hash = ?`,
      )
      .bind(tokenHash, email, askedAt, remindedAt, reminderHash, id, hash)
      .run();
    throw error;
  }
  return link;
}

type Attachment = NonNullable<EmailMessage['attachments']>[number];

async function bookletFile({ readBooklet }: Base, edition: string | null): Promise<Attachment | null> {
  if (edition === null) return null;
  const content = Buffer.from(await readBooklet(edition)).toString('base64');
  return { filename: `${BOOKLET_TITLE}.pdf`, content, type: 'application/pdf' };
}

export const firstNameOf = (name: string): string => firstNamesOf([{ name, email: null, phone: null }]);

function askWords(
  { paper, title, street }: Pick<SigningRow, 'paper' | 'title' | 'street'>,
  from: string,
): string {
  const walk = walkMoment(paper);
  if (walk === 'in') {
    return `${from} asks you to look at the photos and notes of each room at ${street}, and to sign them. If something is missing, write it down before you sign. You don’t need an account.`;
  }
  if (walk === 'out') {
    return `${from} asks you to look at what the rooms at ${street} looked like when you moved out, and to sign it. If you see something differently, write it down before you sign. It doesn’t say who pays for anything, and you don’t need an account.`;
  }
  return `${from} asks you to sign ${nameFor({ paper, title })} for ${street}. You can read it first, and you don’t need an account.`;
}

/** What the button in an email says. */
export const labelFor = (paper: SignedPaper): string =>
  walkMoment(paper) === null ? 'Read it and sign' : 'Look at it and sign';

/** Like every letter to a tenant, in English. */
function askEmail(
  { paper, title, street, expiresAt, senderName, senderEmail }: SigningRow,
  { name, email }: { name: string; email: string },
  link: string,
  booklet: Attachment | null,
): EmailMessage {
  const from = senderName ?? senderEmail ?? 'Your landlord';
  return writeIn(null, () => ({
    to: email,
    subject: `Please sign: ${title} for ${street}`,
    fromName: from,
    ...(senderEmail && { replyTo: senderEmail }),
    ...(booklet && { attachments: [booklet] }),
    ...letter(
      [
        `Hi ${firstNameOf(name)},`,
        askWords({ paper, title, street }, from),
        ...(booklet
          ? [
              `The booklet “${BOOKLET_TITLE}” is attached. Everyone who rents a home that may be from before 1978 gets it. Please read it before you sign.`,
            ]
          : []),
      ],
      { url: link, label: labelFor(paper) },
      [
        `The link is only for you, so please don’t pass it on. It works until ${longDate(dayOf(expiresAt, HOME_TIME_ZONE))}.`,
        'If you’d rather sign on paper, or if something in it isn’t right, just reply to this email.',
      ],
    ),
  }));
}

const pageOf = ({ settings }: Base, signingId: string): string =>
  new URL(`/signings/${signingId}`, settings.appUrl).toString();

function yourTurnEmail(base: Base, to: string, { signing, signers }: Loaded): EmailMessage {
  const tenants = firstNamesOf(
    signers.filter(({ role }) => role === 'Tenant').map(({ name }) => ({ name, email: null, phone: null })),
  );
  const place = placeWords(placeOf(signing));
  return {
    to,
    subject: t`${tenants} signed. It’s your turn`,
    ...letter([t`${tenants} signed the paper for ${place}. It’s final once you sign it, too.`], {
      url: pageOf(base, signing.id),
      label: t`Sign it`,
    }),
  };
}

function declinedEmail(
  base: Base,
  to: string,
  signing: SigningRow,
  { name }: SignerRow,
  reason: string | null,
): EmailMessage {
  const place = placeWords(placeOf(signing));
  return {
    to,
    subject: t`${name} didn’t sign`,
    ...letter(
      [
        t`${name} said no to the paper for ${place}.`,
        ...(reason === null ? [t`They didn’t say why.`] : [t`They wrote: “${reason}”`]),
      ],
      { url: pageOf(base, signing.id), label: t`Open it` },
    ),
  };
}

function notRenewedEmail({ settings }: Base, to: string, signing: SigningRow): EmailMessage {
  const place = placeWords(placeOf(signing));
  return {
    to,
    subject: t`The new term isn’t in your records yet`,
    ...letter(
      [
        t`Everyone signed the renewal for ${place}, so it counts. But the lease in ypuf changed in the meantime, so the new term isn’t in there. Open the lease and check it.`,
      ],
      { url: new URL(`/leases/${signing.leaseId}`, settings.appUrl).toString(), label: t`Open it` },
    ),
  };
}

function copyEmail(
  { paper, title, street, senderName, senderEmail }: SigningRow,
  { name, email }: { name: string; email: string },
  attachment: Attachment,
): EmailMessage {
  return writeIn(null, () => ({
    to: email,
    subject: `Signed by everyone: ${title} for ${street}`,
    ...(senderName && { fromName: senderName }),
    ...(senderEmail && { replyTo: senderEmail }),
    attachments: [attachment],
    ...letter([
      `Hi ${firstNameOf(name)},`,
      `Everyone has signed ${nameFor({ paper, title })} for ${street}. Your complete copy is attached. Please keep it.`,
    ]),
  }));
}

const momentWords = (moment: string): string =>
  new Date(moment).toLocaleString('en-US', {
    timeZone: HOME_TIME_ZONE,
    dateStyle: 'long',
    timeStyle: 'long',
  });

async function fingerprintOf(paper: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', paper);
  return Buffer.from(digest).toString('hex');
}

/** The last page says who signed, when, and how, so that the PDF proves itself without ypuf. */
async function howItWasSigned(
  { signing, signers }: Loaded,
  { host, read }: { host: string; read: Uint8Array },
): Promise<Block[]> {
  const hasNotes = signers.some(({ note }) => note !== null);
  const people = signers.flatMap((signer): Block[] => [
    { kind: 'heading', text: `${signer.name}, ${signer.role}` },
    {
      kind: 'facts',
      rows: [
        ['Signed on', signer.signedAt === null ? '' : momentWords(signer.signedAt)],
        ['Typed their name as', signer.typedName ?? ''],
        ['Signature', signer.strokesJson === null ? 'Typed' : 'Drawn on the screen'],
        ...(signer.email === null ? [] : [['Got the link at', signer.email] satisfies [string, string]]),
        ...(signer.ip === null ? [] : [['Internet address', signer.ip] satisfies [string, string]]),
        ['Signed with', signer.browser ?? 'Not known'],
      ],
    },
  ]);
  return [
    { kind: 'page', title: 'How this was signed' },
    {
      kind: 'text',
      text: `Everyone below was shown this paper on ${host}, agreed to sign it on a screen instead of on paper, and then signed it. Nothing in it changed after it was sent${hasNotes ? ', except for what the tenants added under their names' : ''}.`,
    },
    {
      kind: 'facts',
      rows: [
        ['Paper', `${signing.title}, ${signing.street}`],
        ['Sent on', momentWords(signing.createdAt)],
        ...(signing.booklet === null
          ? []
          : [
              [
                'Sent along',
                `EPA’s booklet “${BOOKLET_TITLE}” (${editionWords(signing.booklet)}), opened by every tenant before signing`,
              ] satisfies [string, string],
            ]),
        ['Fingerprint of the paper (SHA-256)', await fingerprintOf(read)],
      ],
    },
    ...people,
  ];
}

const signaturesOf = (signers: SignerRow[]): SignedAs[] =>
  signers.flatMap((signer) =>
    signer.signedAt === null
      ? []
      : [
          {
            name: signer.name,
            role: signer.role,
            typedName: signer.typedName ?? signer.name,
            strokes: signer.strokesJson === null ? null : (JSON.parse(signer.strokesJson) as Strokes),
            signedOn: new Date(signer.signedAt).toLocaleDateString('en-US', {
              timeZone: HOME_TIME_ZONE,
              dateStyle: 'long',
            }),
          },
        ],
  );

/** The paper with everyone's signatures, and how each of them was made. */
async function drawSigned(base: Base, loaded: Loaded): Promise<Uint8Array> {
  const { signing, signers } = loaded;
  const { host } = new URL(base.settings.appUrl);
  const content = contentOf(loaded);
  const signatures = signaturesOf(signers);
  const marks = marksOf(signing);
  if (marks === null) {
    const last = await howItWasSigned(loaded, { host, read: new TextEncoder().encode(signing.paperJson) });
    return base.drawPaper({ ...content, blocks: [...content.blocks, ...last] }, signatures);
  }
  const sent = signing.sentFileId === null ? null : await base.files.get(signing.sentFileId);
  if (!sent) throw new Error(`The PDF that went out for ${signing.id} is gone`);
  const read = new Uint8Array(await sent.arrayBuffer());
  const last = await howItWasSigned(loaded, { host, read });
  // Its own first page is only for people without a box to sign in.
  const [, ...howOnly] = last;
  const end =
    content.blocks.length > 0
      ? { title: 'Signatures', blocks: [...content.blocks, ...last] }
      : { title: 'How this was signed', blocks: howOnly };
  return base.ownPdf.sign(read, marks, end, signatures);
}

/** Everyone signed. Makes the PDF, keeps it, renews the lease, and sends each of them a copy. */
async function finish(base: Base, loaded: Loaded): Promise<void> {
  const { signing } = loaded;
  const doneAt = base.now.toISOString();
  const bytes = await drawSigned(base, loaded);
  const name = fileNameOf({ ...signing, doneAt });
  const file: StoredFile = {
    id: crypto.randomUUID(),
    name,
    contentType: 'application/pdf',
    sizeBytes: bytes.length,
  };
  const ctx = actingFor(base, signing, YPUF_NAME);
  const isAlreadyDone = new AppError('conflict', 'Everyone has signed this already.');
  const change = {
    statements: [
      base.db
        .prepare(
          `INSERT INTO files (id, cluster_id, account_id, property_id, lease_id, kind, name, content_type, size_bytes,
                              created_at)
           SELECT ?1, cluster_id, ?7, property_id, lease_id, 'document', ?2, ?3, ?4, ?5 FROM signings
           WHERE id = ?6 AND status = 'out'`,
        )
        .bind(file.id, name, file.contentType, file.sizeBytes, doneAt, signing.id, ctx.actor.userId),
      base.db
        .prepare(
          `UPDATE signings SET status = 'done', done_at = ?1, file_id = ?2, is_copy_due = 1
           WHERE id = ?3 AND status = 'out'`,
        )
        .bind(doneAt, file.id, signing.id),
      base.db
        .prepare('UPDATE signers SET is_copy_due = 1 WHERE signing_id = ? AND email IS NOT NULL')
        .bind(signing.id),
      // The signed PDF has everything that was in the one that went out.
      base.db
        .prepare(
          "DELETE FROM files WHERE id = (SELECT sent_file_id FROM signings WHERE id = ? AND status = 'done')",
        )
        .bind(signing.id),
    ] as [D1PreparedStatement, ...D1PreparedStatement[]],
    refused: isAlreadyDone,
    summary: `Keep ${nameFor(signing)} with everyone’s signatures`,
    targetId: signing.id,
    result: null,
  };
  // First, so that a renewal still happens when this stops halfway and starts over an hour later.
  const isInRecords = await renewLease(ctx, signing);
  try {
    await keepFile(base.files, file, bytes, () => applyChange(ctx, 'sign_paper', change, signing.clusterId));
  } catch (error) {
    if (error === isAlreadyDone) return;
    throw error;
  }
  if (!isInRecords) await tellOwner(base, signing, (owner) => notRenewedEmail(base, owner, signing));
  await sendCopies(base, signing.id);
}

/** The signed PDF, by email, to everyone who didn't get it yet. The Texas Property Code gives a landlord 3 days. */
async function sendCopies(base: Base, signingId: string): Promise<void> {
  const { signing, signers } = await loadSigning(base.db, signingId);
  const file = signing.fileId === null ? null : await base.files.get(signing.fileId);
  if (!file) return;
  const attachment = {
    filename: fileNameOf(signing),
    content: Buffer.from(await file.arrayBuffer()).toString('base64'),
    type: 'application/pdf',
  };
  const copyFor = (name: string, email: string) => copyEmail(signing, { name, email }, attachment);
  const { senderEmail, senderName } = signing;
  const isSenderAmongThem = signers.some(({ email }) => email?.toLowerCase() === senderEmail?.toLowerCase());
  if (signing.isCopyDue && senderEmail !== null) {
    const isSent =
      isSenderAmongThem ||
      (await quietly(() => base.sendEmail(copyFor(senderName ?? senderEmail, senderEmail))));
    if (isSent)
      await base.db.prepare('UPDATE signings SET is_copy_due = 0 WHERE id = ?').bind(signingId).run();
  }
  for (const { id, name, email, isCopyDue } of signers) {
    if (isCopyDue && email !== null && (await quietly(() => base.sendEmail(copyFor(name, email))))) {
      await base.db.prepare('UPDATE signers SET is_copy_due = 0 WHERE id = ?').bind(id).run();
    }
  }
}

function renewOperation() {
  const renew = leaseOperations.find(({ name }) => name === 'renew_lease');
  if (!renew) throw new Error('There is no way to renew a lease');
  return renew;
}

/** Goes through the renewal without doing it, so that nobody signs one that can't go into the records. */
export async function requireRenewable(
  ctx: ClusterContext,
  leaseId: string,
  terms: RenewalTerms,
): Promise<void> {
  await renewOperation().prepare(ctx, { leaseId, ...terms });
}

/** The signatures were the yes. Says whether the new term is in the records, also when somebody put it there by hand. */
async function renewLease(ctx: AccountContext, { leaseId, termsJson }: SigningRow): Promise<boolean> {
  if (leaseId === null || termsJson === null) return true;
  const terms = Terms.parse(JSON.parse(termsJson));
  try {
    await runOperation(ctx, renewOperation(), { leaseId, ...terms });
    return true;
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    const same = await ctx.db
      .prepare(
        'SELECT 1 FROM leases WHERE renews_id = ? AND starts_on = ? AND ends_on IS ? AND rent_cents = ?',
      )
      .bind(leaseId, terms.startsOn, terms.endsOn, toCents(terms.rent))
      .first();
    return same !== null;
  }
}

/** Every hour: what went wrong after a signature, such as drawing the PDF or sending an email. */
export async function finishWhatIsSigned(base: Base): Promise<void> {
  const anHourAgo = new Date(base.now.getTime() - MS_PER_HOUR).toISOString();
  const daysAgo = new Date(base.now.getTime() - COPY_DAYS * MS_PER_DAY).toISOString();
  const { results } = await base.db
    .prepare(
      `SELECT id, status FROM signings s
       WHERE (status = 'out' AND NOT EXISTS (SELECT 1 FROM signers WHERE signing_id = s.id AND signed_at IS NULL))
          OR (status = 'out' AND expires_at > ?1 AND landlords_told_at <= ?2 AND EXISTS (
                SELECT 1 FROM signers WHERE signing_id = s.id AND role = 'Landlord' AND email IS NOT NULL
                  AND token_hash IS NULL))
          OR (status = 'done' AND done_at > ?3 AND (is_copy_due = 1 OR EXISTS (
                SELECT 1 FROM signers WHERE signing_id = s.id AND is_copy_due = 1)))
       ORDER BY random() LIMIT 20`,
    )
    .bind(base.now.toISOString(), anHourAgo, daysAgo)
    .all<{ id: string; status: SigningStatus }>();
  // By then no link shows the PDF anymore.
  await base.db
    .prepare(
      `DELETE FROM files WHERE id IN (
         SELECT sent_file_id FROM signings s WHERE expires_at <= ?1 AND (status <> 'out' OR EXISTS (
           SELECT 1 FROM signers WHERE signing_id = s.id AND signed_at IS NULL)))`,
    )
    .bind(expiryFrom(base.now, -SIGNED_SHOWN_DAYS))
    .run();
  for (const { id, status } of results) {
    try {
      await (status === 'done' ? sendCopies(base, id) : moveOn(base, id));
    } catch (error) {
      console.error('A signed paper is still not finished', error instanceof Error ? error.name : 'unknown');
    }
  }
}

export const expiryFrom = (now: Date, days: number): string =>
  new Date(now.getTime() + days * MS_PER_DAY).toISOString();

/** The last moment of a day in Texas, in summer or in winter. */
export const endOfDay = (day: string): string => {
  const inWinter = `${daysAfter(day, 1)}T05:59:59.999Z`;
  return dayOf(inWinter, HOME_TIME_ZONE) === day ? inWinter : `${daysAfter(day, 1)}T04:59:59.999Z`;
};
