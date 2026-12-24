import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { CATEGORIES } from '../../shared/categories.ts';
import { dayName, dayOf, deadline, fileSize, listOf, localDate, plural } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { ApprovalDetail } from '../../shared/records.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { expensesPath } from '../links.ts';
import { houseOf, nameOf, useHomes } from '../properties.ts';
import { progressOf } from '../repairs.ts';
import { useSite } from '../site.tsx';
import { Problem } from '../ui/Field.tsx';
import { FileThumb, fileUrl } from '../ui/FileThumb.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';

const ANSWERED: Record<Exclude<ApprovalDetail['status'], 'pending'>, string> = {
  approved: 'You said yes. It’s done.',
  rejected: 'You said no. Nothing changed.',
  failed: 'You said yes, but it didn’t work.',
  expired: 'This request ran out of time. Nothing changed. Your AI can ask again.',
};

const ACTS: Record<string, string> = {
  book_repair: 'Go ahead',
  change_member_role: 'Change the role',
  invite_member: 'Send the invitation',
  leave_cluster: 'Leave it',
  remove_member: 'Remove them',
  replace_sticker: 'Replace it',
  revoke_invitation: 'Take it back',
  send_message: 'Email it',
  set_how_to_pay: 'Change it',
  text_message: 'Let it text them',
  transfer_property: 'Transfer it',
};

/** What the summary doesn't say, and can't be undone. */
const WARNINGS: Record<string, string> = {
  replace_sticker: 'The one you printed stops working for good. You print the new one and put it up.',
  text_message: 'It gets their numbers and these exact words, and sends them from its own phone.',
  set_how_to_pay: 'Tenants send their rent where this says. Check every letter and number first.',
};

/** The button says what will happen, and only what is lost for good is red. */
function wordsFor(operation: string): { yes: string; no: string; look: string } {
  if (operation.startsWith('delete_')) return { yes: 'Delete it', no: 'Keep it', look: 'danger' };
  return { yes: ACTS[operation] ?? 'Yes, do it', no: 'No', look: 'quiet' };
}

export function ApprovalPage() {
  const { approvalId = '' } = useParams();
  const { data: approval, error, reload } = useRead('get_approval', { approvalId });
  if (approval) return <Decide approval={approval} />;
  return error ? <Failed error={error} onRetry={reload} /> : <Page title="Request">{null}</Page>;
}

/** What a yes led to. A demo sends no email, but a text goes out from the AI's own phone, even there. */
function answeredWords({ status, operation, agent, message }: ApprovalDetail, isDemo: boolean): string {
  if (status === 'pending') return '';
  if (status !== 'approved') return ANSWERED[status];
  if (operation === 'text_message') return `You said yes. ${agent} has the numbers and the words now.`;
  return isDemo && message ? 'You said yes. Outside the demo, it would be on its way.' : ANSWERED.approved;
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
      title={`${agent} is asking`}
      subtitle={home && nameOf(home)}
      back={{ to: '/', label: 'Home' }}
      isAwake={isWaiting}
      {...(home ? { house: houseOf(home) } : {})}
    >
      <div className="decide">
        <h2 className="ask">{summary}</h2>
        <About approval={approval} propertyName={home && nameOf(home)} today={today} />
        {isWaiting ? (
          <>
            {WARNINGS[approval.operation] && <p>{WARNINGS[approval.operation]}</p>}
            {approval.noPhone.length > 0 && (
              <p>There’s no phone number for {listOf(approval.noPhone)}, so this won’t reach them.</p>
            )}
            <p className="soft">
              {agent} asked this for {personId === user.id ? 'you' : person}. Nothing happens unless you say
              yes. Answer {deadline(dayOf(expiresAt), today)}.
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
              <p className="soft">
                Tired of this question?{' '}
                <Link to={`/rules?cluster=${approval.clusterId}`}>Make it a house rule</Link>, and your AI can
                go ahead next time.
              </p>
            )}
          </>
        ) : (
          <>
            <p role="status">
              {answeredWords(approval, site?.isDemo ?? false)} {failure}
            </p>
            <p>
              <Link to="/" className="button quiet">
                Go home
              </Link>
            </p>
          </>
        )}
        <Problem error={decide.error} />
      </div>
    </Page>
  );
}

interface AboutProps {
  approval: ApprovalDetail;
  propertyName: string | undefined;
  today: string;
}

/** The record itself, so nobody has to say yes to a summary. */
function About({ approval, propertyName, today }: AboutProps) {
  const { clusterId, propertyId, expense, bill, file, message, repair } = approval;
  const facts: [string, ReactNode][] = [];
  if (file) {
    facts.push([
      'File',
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
      ['Spent', dayName(spentOn, today)],
      ['Paid to', vendor],
      ['Category', CATEGORIES[category].label],
      ['What for', description],
      [
        'Amount',
        <Link key="amount" to={rows}>
          {dollars(amount)}
        </Link>,
      ],
      ['Receipts', fileCount === 0 ? 'None' : plural(fileCount, 'receipt')],
    );
  }
  if (message) {
    const isText = approval.operation === 'text_message';
    const to = isText ? message.phones.map(({ name, phone }) => `${name}, ${phone}`) : message.to;
    facts.push(['To', listOf(to)], ['Subject', message.subject], ['Message', message.body]);
  }
  if (bill) {
    facts.push(
      ['Due', dayName(bill.dueOn, today)],
      ['Category', CATEGORIES[bill.category].label],
      ['Amount', bill.amount === null ? 'Not in yet' : dollars(bill.amount)],
    );
  }
  if (repair) {
    facts.push(
      ['Where it stands', progressOf(repair, today).words],
      ['More', repair.details],
      ['Photos', repair.photoCount === 0 ? 'None' : plural(repair.photoCount, 'photo')],
      [
        'See it',
        <Link key="repair" to={`/repairs/${repair.id}`}>
          {repair.title}
        </Link>,
      ],
    );
  }
  if (propertyName) {
    facts.push([
      'Property',
      <Link key="property" to={`/properties/${propertyId}`}>
        {propertyName}
      </Link>,
    ]);
  }
  const known = facts.filter(([, value]) => value);
  if (known.length === 0) return null;
  return (
    <dl className="facts">
      {known.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
