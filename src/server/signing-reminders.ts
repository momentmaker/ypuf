import { longDate } from '../shared/dates.ts';
import { dayOf } from '../shared/format.ts';
import { HOME_TIME_ZONE } from '../shared/report.ts';
import { REMIND_AFTER_DAYS } from '../shared/signing.ts';
import { writeIn } from '../shared/translate.ts';
import { type EmailMessage, YPUF_NAME } from './context.ts';
import { letter } from './email.ts';
import { AppError } from './errors.ts';
import { applyChange } from './run.ts';
import {
  actingFor,
  type Base,
  expiryFrom,
  firstNameOf,
  type Loaded,
  labelFor,
  loadSigning,
  nameFor,
  newLink,
  quietly,
  type SigningRow,
} from './signing.ts';
import { isDaytime } from './time-zones.ts';

/** What the log calls it. */
const REMIND = 'remind_signer';
/** An email that didn't go out is tried again every hour for this long. */
const DAYS_TO_TRY = 3;

/** Every hour of the day: one reminder for each person who has had the link for a while. */
export async function remindWhoHasNotSigned(base: Base): Promise<void> {
  if (base.settings.isDemo || !isDaytime(base.now)) return;
  const { results } = await base.db
    .prepare(
      `SELECT signer.id, signing_id AS signingId FROM signers signer JOIN signings s ON s.id = signing_id
       WHERE s.status = 'out' AND s.expires_at > ?1 AND signed_at IS NULL AND email IS NOT NULL
         AND reminded_at IS NULL AND asked_at <= ?2 AND asked_at > ?3
         AND NOT EXISTS (SELECT 1 FROM house_rules r WHERE r.cluster_id = s.cluster_id AND r.reminds_signers = 0)
       ORDER BY random() LIMIT 20`,
    )
    .bind(
      base.now.toISOString(),
      expiryFrom(base.now, -REMIND_AFTER_DAYS),
      expiryFrom(base.now, -REMIND_AFTER_DAYS - DAYS_TO_TRY),
    )
    .all<{ id: string; signingId: string }>();
  for (const { id, signingId } of results) await remind(base, await loadSigning(base.db, signingId), id);
}

/** Others get theirs first, so by now the paper can be taken back, or go to another address. */
async function remind(base: Base, { signing, signers }: Loaded, signerId: string): Promise<void> {
  const signer = signers.find(({ id }) => id === signerId);
  if (!signer || signing.senderId === null) return;
  const { name, email, askedAt } = signer;
  if (email === null || askedAt === null) return;
  const { link, hash } = await newLink(base);
  const isSent = await quietly(async () => {
    const change = {
      statements: [
        base.db
          .prepare(
            `UPDATE signers SET reminded_at = ?1, reminder_hash = ?2
             WHERE id = ?3 AND email = ?4 AND asked_at = ?5
               AND reminded_at IS NULL AND signed_at IS NULL AND declined_at IS NULL
               AND EXISTS (SELECT 1 FROM signings WHERE id = signing_id AND status = 'out' AND expires_at > ?1)`,
          )
          .bind(base.now.toISOString(), hash, signerId, email, askedAt),
      ] as [D1PreparedStatement],
      refused: new AppError('conflict', 'They were reminded already.'),
      summary: `Remind ${name} to sign ${nameFor(signing)}`,
      targetId: signerId,
      afterwards: () => base.sendEmail(reminderEmail(signing, { name, email, askedAt }, link)),
      result: null,
    };
    await applyChange(actingFor(base, signing, YPUF_NAME), REMIND, change, signing.clusterId);
  });
  if (isSent) return;
  await base.db.batch([
    base.db
      .prepare(
        `DELETE FROM activity_log WHERE operation = ? AND target_id = ? AND created_at = ?
           AND EXISTS (SELECT 1 FROM signers WHERE reminder_hash = ?)`,
      )
      .bind(REMIND, signerId, base.now.toISOString(), hash),
    base.db
      .prepare('UPDATE signers SET reminded_at = NULL, reminder_hash = NULL WHERE reminder_hash = ?')
      .bind(hash),
  ]);
}

/** Short, because they have everything already. */
function reminderEmail(
  { paper, title, street, expiresAt, senderName, senderEmail }: SigningRow,
  { name, email, askedAt }: { name: string; email: string; askedAt: string },
  link: string,
): EmailMessage {
  const from = senderName ?? senderEmail ?? 'Your landlord';
  const inTexas = (moment: string) => longDate(dayOf(moment, HOME_TIME_ZONE));
  return writeIn(null, () => ({
    to: email,
    subject: `A reminder to sign: ${title} for ${street}`,
    fromName: from,
    ...(senderEmail && { replyTo: senderEmail }),
    ...letter(
      [
        `Hi ${firstNameOf(name)},`,
        `On ${inTexas(askedAt)}, ${from} sent you ${nameFor({ paper, title })} for ${street}. It still needs your signature.`,
      ],
      { url: link, label: labelFor(paper) },
      [
        `The link is only for you, so please don’t pass it on. It works until ${inTexas(expiresAt)}.`,
        'If something in it isn’t right, or if you’d rather sign on paper, just reply to this email.',
      ],
    ),
  }));
}
