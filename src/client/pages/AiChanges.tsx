import { useState } from 'react';
import { Link } from 'react-router';
import { type AiChange, UNDO_DAYS, type Undone } from '../../shared/ai-changes.ts';
import { asDone, dayName, dayOf, localDate, timeOfDay } from '../../shared/format.ts';
import type { Cluster } from '../../shared/records.ts';
import { plural, say, t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { Problem } from '../ui/Field.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { toVisits, type Visit } from '../visits.ts';

const TITLE = t`What your AI did`;

export function AiChangesPage() {
  const cluster = useChosenCluster();
  return (
    <Page title={TITLE}>
      {cluster ? <Visits key={cluster.id} cluster={cluster} /> : <p>{t`Nothing is shared with you yet.`}</p>}
    </Page>
  );
}

const CHANGES_AT_FIRST = 50;
const MOST_CHANGES = 1000;

function Visits({ cluster: { id: clusterId } }: { cluster: Cluster }) {
  const { canWrite } = useRole(clusterId);
  const [limit, setLimit] = useState(CHANGES_AT_FIRST);
  const { data: changes, error } = useRead('list_ai_changes', { clusterId, limit });
  return (
    <>
      <ClusterSelect value={clusterId} />
      <p>{tx`Take back one thing, or everything from a visit. What you changed since stays, and so does what you said yes to, such as a booked repair. After ${UNDO_DAYS} days it’s too late.`}</p>
      <Problem error={error} />
      {changes?.length === 0 && (
        <p className="nothing">
          {tx`Nothing yet. ${<Link to="/settings">{t`Connect your AI`}</Link>}, and what it does shows up here.`}
        </p>
      )}
      {changes &&
        toVisits(changes).map((visit) => (
          <OneVisit key={visit.changes.at(-1)?.id} visit={visit} clusterId={clusterId} canWrite={canWrite} />
        ))}
      {changes?.length === limit && limit < MOST_CHANGES && (
        <p className="after-table">
          <button
            type="button"
            className="text-button"
            onClick={() => setLimit(MOST_CHANGES)}
          >{t`Show more`}</button>
        </p>
      )}
    </>
  );
}

interface OneVisitProps {
  visit: Visit;
  clusterId: string;
  canWrite: boolean;
}

function OneVisit({ visit, clusterId, canWrite }: OneVisitProps) {
  const { agent, person, endedAt, changes } = visit;
  const [outcome, setOutcome] = useState<Undone | null>(null);
  const possible = changes.filter(({ undo }) => undo === 'possible').map(({ id }) => id);
  const day = dayName(dayOf(endedAt), localDate(new Date()));
  return (
    <Section
      className="visit"
      title={agent}
      action={
        canWrite &&
        possible.length > 1 && (
          <Confirm
            label={t`Undo all of it`}
            isQuiet
            question={t`Take back ${plural(possible.length, 'change')}?`}
            yes={t`Undo them`}
            onYes={async () =>
              setOutcome(await op<Undone>('undo_changes', { clusterId, changeIds: possible }))
            }
          >{t`What you changed since stays the way it is. This can’t be undone itself.`}</Confirm>
        )
      }
    >
      <p className="soft">{tx`${day} at ${timeOfDay(endedAt)}, for ${person ?? t`someone who left`}`}</p>
      {outcome && <Outcome undone={outcome} />}
      <ul className="rows">
        {changes.map((change) => (
          <OneChange key={change.id} change={change} clusterId={clusterId} canWrite={canWrite} />
        ))}
      </ul>
    </Section>
  );
}

function Outcome({ undone: { undone, kept } }: { undone: Undone }) {
  return (
    <div className="undone" role="status">
      <p>{tx`${plural(undone, 'change')} taken back.`}</p>
      {kept.length > 0 && (
        <>
          <p>{tx`${plural(kept.length, 'change')} stayed:`}</p>
          <ul>
            {kept.map(({ id, summary, why }) => (
              <li key={id}>
                {asDone(summary)}. {say(why)}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function OneChange({ change, clusterId, canWrite }: Omit<OneVisitProps, 'visit'> & { change: AiChange }) {
  const { id, summary, undo } = change;
  const words = asDone(summary);
  const takeBack = useAction(() => op('undo_changes', { clusterId, changeIds: [id] }));
  return (
    <li>
      <div className="row">
        <span className={undo === 'done' ? 'grow taken-back' : 'grow'}>{words}</span>
        {undo === 'done' && <span className="soft">{t`Taken back`}</span>}
        {undo === 'possible' && canWrite && (
          <button
            type="button"
            className="text-button quiet"
            disabled={takeBack.isBusy}
            onClick={() => takeBack.run()}
            aria-label={t`Undo: ${words}`}
          >{t`Undo`}</button>
        )}
      </div>
      <Problem error={takeBack.error} />
    </li>
  );
}
