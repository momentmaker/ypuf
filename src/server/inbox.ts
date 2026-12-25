import PostalMime, { type Attachment, type Email } from 'postal-mime';
import { MS_PER_DAY } from '../shared/dates.ts';
import { takenOn } from '../shared/photo-date.ts';
import { type AccountContext, type Actor, EMAIL_NAME } from './context.ts';
import { AppError } from './errors.ts';
import { detectType, keepFile, MAX_FILE_BYTES, type StoredFile, storageUsed } from './files.ts';
import type { Change } from './operation.ts';
import { applyChange } from './run.ts';

/** No letters or numbers that look alike, because people read these out loud. */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const TOKEN_LENGTH = 16;
const TOKEN_IN_ADDRESS = new RegExp(`\\+([a-z0-9]{${TOKEN_LENGTH}})@`, 'i');

const MOST_FILES_IN_AN_EMAIL = 20;
/** Someone who finds out an address can fill the mailbox, but only so fast. */
const MOST_ENTRIES_A_DAY = 200;
/** A picture in the text that is smaller than this is a logo in somebody's signature, not a receipt. */
const LOGO_BYTES = 30 * 1024;

const OPERATION = 'receive_email';

/** The part before the plus sign. The email rule in cloudflare.config.ts is for this name. */
export const INBOX_NAME = 'receipts';

export function inboxAddress(token: string, domain: string): string {
  return `${INBOX_NAME}+${token}@${domain}`;
}

export function newInboxToken(): string {
  return [...crypto.getRandomValues(new Uint32Array(TOKEN_LENGTH))]
    .map((value) => ALPHABET[value % ALPHABET.length])
    .join('');
}

/** An inbox stops working when the person whose storage it uses can no longer add files to the cluster. */
export const LIVE_INBOX = `
  FROM inboxes i
  JOIN memberships m ON m.cluster_id = i.cluster_id AND m.user_id = i.account_id AND m.role IN ('manager', 'admin')`;

type Mail = Pick<ForwardableEmailMessage, 'from' | 'to' | 'raw'>;
type Base = Pick<AccountContext, 'db' | 'files' | 'settings' | 'now'>;

interface OpenInbox {
  token: string;
  clusterId: string;
  accountId: string;
}

/**
 * Keeps the PDFs and photos attached to an email as unfiled receipts. Nothing the email says is ever followed:
 * its subject and text aren't even read. An unknown address gets no answer, so nobody can find out which ones work.
 */
export async function receiveEmail(base: Base, mail: Mail): Promise<void> {
  const inbox = await findInbox(base, mail.to);
  if (!inbox) return;
  const email = await PostalMime.parse(mail.raw).catch(() => null);
  const sender = senderOf(email, mail.from);
  const attached = (email?.attachments ?? []).filter((attachment) => !isLogo(attachment));

  let kept = 0;
  let isFull = false;
  for (const attachment of attached.slice(0, MOST_FILES_IN_AN_EMAIL)) {
    const outcome = await keepReceipt(base, inbox, attachment, sender);
    if (outcome === 'kept') kept += 1;
    if (outcome === 'full') isFull = true;
  }
  await noteArrival(base, inbox, summaryOf({ sender, leftOut: attached.length - kept, kept, isFull }));
}

async function findInbox({ db, now }: Base, to: string): Promise<OpenInbox | null> {
  const token = TOKEN_IN_ADDRESS.exec(to)?.[1]?.toLowerCase();
  if (!token) return null;
  const inbox = await db
    .prepare(
      `SELECT i.token, i.cluster_id AS clusterId, i.account_id AS accountId,
              (SELECT count(*) FROM activity_log
               WHERE cluster_id = i.cluster_id AND operation = ?1 AND created_at > ?2) AS entries
       ${LIVE_INBOX} WHERE i.token = ?3`,
    )
    .bind(OPERATION, new Date(now.getTime() - MS_PER_DAY).toISOString(), token)
    .first<OpenInbox & { entries: number }>();
  if (!inbox) return null;
  if (inbox.entries < MOST_ENTRIES_A_DAY) return inbox;
  console.warn(`Cluster ${inbox.clusterId} got too much email in a day, so the rest is dropped`);
  return null;
}

function bytesOf({ content }: Attachment): Uint8Array {
  return typeof content === 'string' ? new TextEncoder().encode(content) : new Uint8Array(content);
}

function isLogo(attachment: Attachment): boolean {
  const { related, disposition, contentId } = attachment;
  const isInTheText = related === true || (disposition === 'inline' && contentId !== undefined);
  return isInTheText && bytesOf(attachment).length < LOGO_BYTES;
}

function cleanLine(text: string, maxLength: number): string {
  return text
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .trim()
    .slice(0, maxLength)
    .toWellFormed();
}

/** Only what the email claims. Anyone can write any sender. */
function senderOf(email: Email | null, envelopeFrom: string): string {
  return cleanLine(email?.from?.address || envelopeFrom, 200) || 'someone';
}

const actorFor = (inbox: OpenInbox): Actor => ({
  userId: inbox.accountId,
  agentName: EMAIL_NAME,
  canWrite: true,
});

async function keepReceipt(
  base: Base,
  inbox: OpenInbox,
  attachment: Attachment,
  sender: string,
): Promise<'kept' | 'full' | 'unusable'> {
  const bytes = bytesOf(attachment);
  const contentType = detectType(bytes);
  if (!contentType || bytes.length > MAX_FILE_BYTES) return 'unusable';
  const { storageLimitBytes } = base.settings;
  if ((await storageUsed(base.db, inbox.accountId)) + bytes.length > storageLimitBytes) return 'full';

  const file: StoredFile = {
    id: crypto.randomUUID(),
    name: cleanLine(attachment.filename ?? '', 200) || 'Emailed receipt',
    contentType,
    sizeBytes: bytes.length,
  };
  const insert = base.db
    .prepare(
      `INSERT INTO files (id, cluster_id, account_id, kind, name, content_type, size_bytes, created_at, emailed_by,
                          taken_on)
       SELECT ?1, i.cluster_id, i.account_id, 'receipt', ?2, ?3, ?4, ?5, ?6, ?9 ${LIVE_INBOX}
       WHERE i.token = ?7
         AND (SELECT COALESCE(sum(size_bytes), 0) FROM files WHERE account_id = i.account_id) + ?4 <= ?8`,
    )
    .bind(
      file.id,
      file.name,
      contentType,
      file.sizeBytes,
      base.now.toISOString(),
      sender,
      inbox.token,
      storageLimitBytes,
      takenOn(bytes, base.now),
    );
  const change: Change<null> = {
    statements: [insert],
    refused: new AppError('limit_reached', 'This account is out of storage.'),
    summary: `Add receipt ${file.name}, emailed by ${sender}`,
    targetId: file.id,
    result: null,
  };
  try {
    await keepFile(base.files, file, bytes, () =>
      applyChange({ ...base, actor: actorFor(inbox) }, OPERATION, change, inbox.clusterId),
    );
    return 'kept';
  } catch (error) {
    if (error instanceof AppError) return 'full';
    throw error;
  }
}

/** Null when everything in it was kept, because each receipt already has its own entry. */
function summaryOf(email: { sender: string; kept: number; leftOut: number; isFull: boolean }): string | null {
  const { sender, kept, leftOut, isFull } = email;
  if (kept === 0 && leftOut === 0) return `Get an email from ${sender} with no receipt attached`;
  if (leftOut === 0) return null;
  const what = leftOut === 1 ? '1 attachment' : `${leftOut} attachments`;
  const why = isFull ? 'Storage is full' : 'ypuf keeps photos and PDFs up to 20 MB';
  return `Leave out ${what} from ${sender}. ${why}`;
}

async function noteArrival(base: Base, inbox: OpenInbox, summary: string | null): Promise<void> {
  const change: Change<null> = {
    statements: [
      base.db
        .prepare('UPDATE inboxes SET last_email_at = ? WHERE token = ?')
        .bind(base.now.toISOString(), inbox.token),
    ],
    refused: new AppError('not_found', 'The inbox was replaced while this email was read.'),
    summary,
    targetId: inbox.clusterId,
    result: null,
  };
  await applyChange({ ...base, actor: actorFor(inbox) }, OPERATION, change, inbox.clusterId);
}
