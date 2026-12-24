import { Link, useParams } from 'react-router';
import type { Approval } from '../../shared/records.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { dayOf, deadline, localDate } from '../format.ts';
import { Problem } from '../ui/Field.tsx';
import { Page } from '../ui/Shell.tsx';
import { Failed } from './Failed.tsx';

const ANSWERED: Record<Exclude<Approval['status'], 'pending'>, string> = {
  approved: 'You said yes. It’s done.',
  rejected: 'You said no. Nothing changed.',
  failed: 'You said yes, but it didn’t work.',
  expired: 'This request ran out of time. Nothing changed. Your AI can ask again.',
};

export function ApprovalPage() {
  const { approvalId = '' } = useParams();
  const { data: approval, error, reload } = useRead('get_approval', { approvalId });
  if (approval) return <Decide approval={approval} />;
  return error ? <Failed error={error} onRetry={reload} /> : <Page title="Request">{null}</Page>;
}

function Decide({ approval }: { approval: Approval }) {
  const { id: approvalId, agent, person, personId, summary, status, failure, expiresAt } = approval;
  const { user } = useAccount();
  const today = localDate(new Date());
  const decide = useAction((approve: boolean) => op('decide_approval', { approvalId, approve }));
  return (
    <Page title={`${agent} is asking`} back={{ to: '/', label: 'Home' }}>
      <div className="decide">
        <p className="ask">{summary}</p>
        {status === 'pending' ? (
          <>
            <p className="soft">
              {agent} asked this for {personId === user.id ? 'you' : person}. Nothing happens unless you say
              yes. Answer {deadline(dayOf(expiresAt), today)}.
            </p>
            <div className="form-actions">
              <button
                type="button"
                className="button"
                disabled={decide.isBusy}
                onClick={() => decide.run(true)}
              >
                Yes, do it
              </button>
              <button
                type="button"
                className="button quiet"
                disabled={decide.isBusy}
                onClick={() => decide.run(false)}
              >
                No
              </button>
            </div>
          </>
        ) : (
          <>
            <p role="status">
              {ANSWERED[status]} {failure}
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
