import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { dayName, timeOfDay } from '../../shared/format.ts';
import { type Notice, noticeProblems } from '../../shared/notices.ts';
import type { ProofCase } from '../../shared/proof.ts';
import type { LeaseDetail } from '../../shared/records.ts';
import { say, t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { op } from '../api.ts';
import { WAYS } from '../notices.ts';
import { Confirm } from './Confirm.tsx';
import { FileThumb, fileUrl } from './FileThumb.tsx';
import { NoticeForm } from './NoticeForm.tsx';
import { PaperSheet } from './PaperSheet.tsx';
import { Section } from './Section.tsx';
import './notices.css';

interface NoticesProps {
  lease: LeaseDetail;
  today: string;
  canWrite: boolean;
}

/** What a case about this lease is most likely about. */
const likelyCase = ({ movedOutOn, notices: [last] }: LeaseDetail): ProofCase => {
  if (movedOutOn !== null) return 'deposit';
  return last?.kind === 'vacate' ? 'leaving' : 'rent';
};

/** Only when something goes wrong. Most leases never need it. */
export function Notices({ lease, today, canWrite }: NoticesProps) {
  const { user } = useAccount();
  const { hash } = useLocation();
  const [isAdding, setAdding] = useState(false);
  const { id: leaseId, clusterId, notices, isLate, movedOutOn } = lease;
  const isNeeded = isLate || notices.length > 0 || movedOutOn !== null || hash === '#notices';
  if (!isNeeded) return null;
  return (
    <Section id="notices" title={t`If it goes to court`}>
      <p>{t`What was due and paid, what you wrote them, how they got your notice, and what the rooms looked like: one PDF for the judge.`}</p>
      {notices.length > 0 && (
        <ul className="notices">
          {notices.map((notice) => (
            <li key={notice.id}>
              <NoticeRow notice={notice} lease={lease} today={today} canWrite={canWrite} />
            </li>
          ))}
        </ul>
      )}
      {isAdding ? (
        <NoticeForm
          clusterId={clusterId}
          leaseId={leaseId}
          what={null}
          givenOn={today}
          givenBy={user.name}
          onDone={() => setAdding(false)}
          onClose={() => setAdding(false)}
        />
      ) : (
        <div className="form-actions after">
          <Link
            className="button quiet"
            to={`/leases/${leaseId}/proof?about=${likelyCase(lease)}`}
          >{t`Make the proof folder`}</Link>
          {canWrite && movedOutOn === null && (
            <Link
              className="text-button"
              to={`/papers/pay_or_vacate?cluster=${clusterId}&lease=${leaseId}`}
            >{t`Write a notice`}</Link>
          )}
          {canWrite && (
            <button type="button" className="text-button" onClick={() => setAdding(true)}>
              {t`They already got one`}
            </button>
          )}
        </div>
      )}
    </Section>
  );
}

function NoticeRow({ notice, lease, today, canWrite }: NoticesProps & { notice: Notice }) {
  const [isFixing, setFixing] = useState(false);
  const { id: noticeId, title, paper, leaveBy, givenOn, givenAt, how, details, givenBy, files } = notice;
  if (isFixing) {
    return (
      <NoticeForm
        clusterId={lease.clusterId}
        leaseId={lease.id}
        what={{ notice }}
        givenOn={givenOn}
        givenBy=""
        onDone={() => setFixing(false)}
        onClose={() => setFixing(false)}
      />
    );
  }
  const day = dayName(givenOn, today);
  const when = givenAt === null ? day : `${day}, ${timeOfDay(`${givenOn}T${givenAt}`)}`;
  const facts: [string, string | null][] = [
    [t`They got it`, when],
    [t`How`, WAYS[how].label],
    [WAYS[how].ask, details],
    [t`Given by`, givenBy],
    [t`Time until`, leaveBy && dayName(leaveBy, today)],
  ];
  return (
    <details className="more">
      <summary>
        {say(title)} <span className="soft">{day}</span>
      </summary>
      <dl className="facts">
        {facts.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
      {lease.state === 'TX' &&
        noticeProblems(notice).map((problem) => (
          <p key={problem} className="hint">
            {problem}
          </p>
        ))}
      {files.length > 0 && (
        <ul className="notice-files">
          {files.map((file) => (
            <li key={file.id}>
              <a href={fileUrl(file.id)} target="_blank" rel="noreferrer">
                <FileThumb file={file} alt={file.name} />
              </a>
            </li>
          ))}
        </ul>
      )}
      {paper && (
        <details className="notice-words">
          <summary>{t`What it says`}</summary>
          <PaperSheet paper={paper} />
        </details>
      )}
      {canWrite && (
        <div className="row-actions">
          <button
            type="button"
            className="text-button quiet"
            onClick={() => setFixing(true)}
          >{t`Edit`}</button>
          <Confirm
            label={t`Delete`}
            isQuiet
            question={t`Delete this notice?`}
            yes={t`Delete it`}
            onYes={() => op('delete_notice', { noticeId })}
          >{t`ypuf forgets when and how they got it. The photos stay with the lease.`}</Confirm>
        </div>
      )}
    </details>
  );
}
