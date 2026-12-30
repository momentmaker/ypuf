import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { CATEGORIES } from '../../shared/categories.ts';
import { dayName, dayOf, deadline, fileSize, listOf, localDate } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { ApprovalDetail } from '../../shared/records.ts';
import { known, plural, say, t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { expensesPath } from '../links.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import { progressOf } from '../repairs.ts';
import { tx } from '../rich.tsx';
import { useSite } from '../site.tsx';
import { Problem } from '../ui/Field.tsx';
import { FileThumb, fileUrl } from '../ui/FileThumb.tsx';
import { MarkSpots } from '../ui/MarkSpots.tsx';
import { PaperSheet } from '../ui/PaperSheet.tsx';
import { PdfInk } from '../ui/PdfInk.tsx';
import { PdfPages } from '../ui/PdfPages.tsx';
import { WithBooklet } from '../ui/SendToSign.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';

const ANSWERED: Record<Exclude<ApprovalDetail['status'], 'pending'>, string> = {
  approved: t`You said yes. It’s done.`,
  rejected: t`You said no. Nothing changed.`,
  failed: t`You said yes, but it didn’t work.`,
  expired: t`This request ran out of time. Nothing changed. Your AI can ask again.`,
};

const ACTS: Record<string, string> = {
  answer_application: t`Email it`,
  book_repair: t`Go ahead`,
  change_member_role: t`Change the role`,
  invite_member: t`Send the invitation`,
  leave_cluster: t`Leave it`,
  remove_member: t`Remove them`,
  replace_sticker: t`Replace it`,
  revoke_invitation: t`Take it back`,
  send_for_signing: t`Send it to sign`,
  send_message: t`Email it`,
  send_own_paper: t`Send it to sign`,
  send_signing_again: t`Send it again`,
  send_walk_through: t`Send it to sign`,
  set_how_to_pay: t`Change it`,
  take_applications: t`Go ahead`,
  text_message: t`Let it text them`,
  transfer_property: t`Transfer it`,
};

const SAVE_LEASES_FIRST = t`Signed leases go, too. Save them first, because the law wants some of them kept for years.`;

/** What the summary doesn't say, and can't be undone. */
const WARNINGS: Record<string, string> = {
  answer_application: t`Call them, too. A call or a mailed letter is what the law goes by.`,
  delete_cluster: SAVE_LEASES_FIRST,
  delete_property: SAVE_LEASES_FIRST,
  replace_sticker: t`The one you printed stops working for good. You print the new one and put it up.`,
  send_for_signing: t`You still sign last yourself, and nothing counts before that.`,
  send_own_paper: t`You still sign last yourself, and nothing counts before that.`,
  send_walk_through: t`You still sign last yourself, and nothing counts before that.`,
  take_applications: t`Anyone who scans the sign in the yard sees the ad, and can apply.`,
  text_message: t`It gets their numbers and these exact words, and sends them from its own phone.`,
  set_how_to_pay: t`Tenants send their rent where this says. Check every letter and number first.`,
};

/** The button says what will happen, and only what is lost for good is red. */
function wordsFor(operation: string): { yes: string; no: string; look: string } {
  if (operation.startsWith('delete_')) return { yes: t`Delete it`, no: t`Keep it`, look: 'danger' };
  return { yes: ACTS[operation] ?? t`Yes, do it`, no: t`No`, look: 'quiet' };
}

export function ApprovalPage() {
  const { approvalId = '' } = useParams();
  const { data: approval, error, reload } = useRead('get_approval', { approvalId });
  if (approval) return <Decide approval={approval} />;
  return error ? <Failed error={error} onRetry={reload} /> : <Page title={t`Request`}>{null}</Page>;
}

/** What a yes led to. A demo sends no email, but a text goes out from the AI's own phone, even there. */
function answeredWords({ status, operation, agent, message }: ApprovalDetail, isDemo: boolean): string {
  if (status === 'pending') return '';
  if (status !== 'approved') return ANSWERED[status];
  if (operation === 'text_message') return t`You said yes. ${agent} has the numbers and the words now.`;
  const isEmail = message !== null || operation === 'answer_application';
  return isDemo && isEmail ? t`You said yes. Outside the demo, it would be on its way.` : ANSWERED.approved;
}

function Decide({ approval }: { approval: ApprovalDetail }) {
  const { id: approvalId, agent, person, personId, summary, status, failure, expiresAt } = approval;
  const { user } = useAccount();
  const site = useSite();
  const { homes } = useHomes();
  const today = localDate(new Date());
  const decide = useAction((approve: boolean) => op('decide_approval', { approvalId, approve }));
  const { yes, no, look } = wordsFor(approval.operation);
  const home = homes?.find(({ id }) => id === approval.propertyId);
  const isWaiting = status === 'pending';
  return (
    <Page
      title={t`${agent} is asking`}
      subtitle={home && nameOf(home)}
      back={{ to: '/', label: t`Home` }}
      isAwake={isWaiting}
      {...(home ? { house: houseOf(home) } : {})}
    >
      <div className="decide">
        <h2 className="decide-what">{say(summary)}</h2>
        <About approval={approval} propertyName={home && nameOf(home)} today={today} />
        {approval.toSign && <PaperToSend toSign={approval.toSign} />}
        {approval.letters.map(({ to, subject, body }) => (
          <dl key={to} className="facts">
            <div>
              <dt>{t`To`}</dt>
              <dd>{to}</dd>
            </div>
            <div>
              <dt>{t`Subject`}</dt>
              <dd>{subject}</dd>
            </div>
            <div>
              <dt>{t`Message`}</dt>
              <dd>{body}</dd>
            </div>
          </dl>
        ))}
        {isWaiting ? (
          <>
            {WARNINGS[approval.operation] && <p>{WARNINGS[approval.operation]}</p>}
            {approval.warning && <p>{say(approval.warning)}</p>}
            {approval.noPhone.length > 0 && (
              <p>{tx`There’s no phone number for ${listOf(approval.noPhone)}, so this won’t reach them.`}</p>
            )}
            <p className="soft">
              {tx`${agent} asked this for ${personId === user.id ? t`you` : person}. Nothing happens unless you say yes. Answer ${deadline(dayOf(expiresAt), today)}.`}
            </p>
            <div className="form-actions">
              <button
                type="button"
                className={`button ${look}`}
                disabled={decide.isBusy}
                onClick={() => decide.run(true)}
              >
                {yes}
              </button>
              <button
                type="button"
                className="button quiet"
                disabled={decide.isBusy}
                onClick={() => decide.run(false)}
              >
                {no}
              </button>
            </div>
            {approval.couldBeRule && (
              <p className="soft">{tx`Tired of this question? ${<Link to={`/by-itself?cluster=${approval.clusterId}`}>{t`Make it a house rule`}</Link>}, and your AI can go ahead next time.`}</p>
            )}
          </>
        ) : (
          <>
            <p role="status">
              {answeredWords(approval, site?.isDemo ?? false)} {say(failure ?? '')}
            </p>
            <p>
              <Link to="/" className="button quiet">{t`Go home`}</Link>
            </p>
          </>
        )}
        <Problem error={decide.error} />
      </div>
    </Page>
  );
}

/** The paper itself, with every answer in its place. */
function PaperToSend({ toSign }: { toSign: NonNullable<ApprovalDetail['toSign']> }) {
  const { content, own, booklet } = toSign;
  return (
    <>
      {booklet !== null && <WithBooklet edition={booklet} />}
      {own && (
        <PdfPages url={fileUrl(own.fileId)}>
          {(index, page) => (
            <>
              <PdfInk index={index} page={page} filled={own.filled} />
              <MarkSpots index={index} marks={own.marks} />
            </>
          )}
        </PdfPages>
      )}
      {(!own || content.blocks.length > 0) && <PaperSheet paper={content} />}
    </>
  );
}

interface AboutProps {
  approval: ApprovalDetail;
  propertyName: string | undefined;
  today: string;
}

/** The record itself, so nobody has to say yes to a summary. */
function About({ approval, propertyName, today }: AboutProps) {
  const { clusterId, propertyId, expense, bill, file, message, repair, toSign, application } = approval;
  const facts: [string, ReactNode][] = [];
  if (file) {
    facts.push([
      t`File`,
      <a key="file" className="file" href={fileUrl(file.id)} target="_blank" rel="noreferrer">
        <FileThumb file={file} />
        <span>
          <span className="name">{file.name}</span>
          <span className="soft">{fileSize(file.sizeBytes)}</span>
        </span>
      </a>,
    ]);
  }
  if (expense) {
    const { spentOn, vendor, category, description, amount, fileCount } = expense;
    const rows = expensesPath({
      cluster: clusterId,
      year: Number(spentOn.slice(0, 4)),
      property: expense.propertyId,
      category,
    });
    facts.push(
      [t`Spent`, dayName(spentOn, today)],
      [t`Paid to`, vendor],
      [t`Category`, CATEGORIES[category].label],
      [t`What for`, description],
      [
        t`Amount`,
        <Link key="amount" to={rows}>
          {dollars(amount)}
        </Link>,
      ],
      [t`Receipts`, fileCount === 0 ? t`None` : plural(fileCount, 'receipt')],
    );
  }
  if (message) {
    const isText = approval.operation === 'text_message';
    const to = isText ? message.phones.map(({ name, phone }) => `${name}, ${phone}`) : message.to;
    facts.push([t`To`, listOf(to)], [t`Subject`, message.subject], [t`Message`, message.body]);
  }
  if (toSign) {
    const to = Object.entries(toSign.emails).filter(([, email]) => email);
    facts.push([t`To`, listOf(to.map(([name, email]) => `${name}, ${email}`))]);
  }
  if (application) {
    facts.push([
      t`Who applied`,
      <Link key="application" to={`/applications/${application.id}`}>
        {application.names}
      </Link>,
    ]);
  }
  if (bill) {
    facts.push(
      [t`Due`, dayName(bill.dueOn, today)],
      [t`Category`, CATEGORIES[bill.category].label],
      [t`Amount`, bill.amount === null ? t`Not in yet` : dollars(bill.amount)],
    );
  }
  if (repair) {
    facts.push(
      [t`Where it stands`, progressOf(repair, today).words],
      [t`More`, repair.details],
      [t`Photos`, repair.photoCount === 0 ? t`None` : plural(repair.photoCount, 'photo')],
      [
        t`See it`,
        <Link key="repair" to={`/repairs/${repair.id}`}>
          {known(repair.title)}
        </Link>,
      ],
    );
  }
  if (propertyName) {
    facts.push([
      t`Property`,
      <Link key="property" to={`/properties/${propertyId}`}>
        {propertyName}
      </Link>,
    ]);
  }
  const told = facts.filter(([, value]) => value);
  if (told.length === 0) return null;
  return (
    <dl className="facts">
      {told.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
