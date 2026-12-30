import { useState } from 'react';
import { Link } from 'react-router';
import { unitWords } from '../../shared/buildings.ts';
import type { Asked } from '../../shared/home.ts';
import { firstNamesOf } from '../../shared/letters.ts';
import { needPath } from '../../shared/need-words.ts';
import type { PropertyWithOwners } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { moveInWords } from '../answers.ts';
import { useAction } from '../data.ts';
import { needInCard, type Room } from '../inside.ts';
import { newLeasePath, newListingPath } from '../links.ts';
import { standingWords } from '../rent.ts';
import { Problem } from './Field.tsx';
import { type Finished, NeedAction } from './NeedAction.tsx';
import './room-card.css';
import { Thing } from './Thing.tsx';
import type { ThingName } from './thing-names.ts';

const THING_OF: Record<Asked['kind'], ThingName> = {
  rent: 'door',
  deadline: 'week',
  bill: 'envelope',
  receipt: 'receipt',
  repair: 'toolbox',
  equipment: 'toolbox',
  signing: 'papers',
  application: 'sign',
  message: 'phone',
  protest: 'courthouse',
  hearing: 'courthouse',
  request: 'checklist',
  offer: 'lightSwitch',
};

interface RoomCardProps {
  property: PropertyWithOwners;
  /** Null for what is about the house itself. */
  room: Room | null;
  needs: Asked[];
  today: string;
  canWrite: boolean;
}

/** Who lives in the room somebody looks at, and what to do there. */
export function RoomCard({ property, room, needs, today, canWrite }: RoomCardProps) {
  // Stays after the last one is done, so that it can still be taken back.
  const [done, setDone] = useState<Finished | null>(null);
  const undo = useAction(async (last: Finished) => {
    await last.undo?.();
    setDone(null);
  });
  const lease = room?.lease;
  const next = lease ? undefined : room?.next;
  const link = lease ?? next;
  const unit = room?.name == null ? null : unitWords(room.name);
  const owesNow = needs.some((need) => need.kind === 'rent' && need.recordId === lease?.id);
  return (
    <section className="room-card" aria-live="polite">
      <h2>{room === null ? t`The house` : lease ? firstNamesOf(lease.tenants) : (unit ?? t`Empty`)}</h2>
      {room !== null && (
        <p className="soft">
          {lease
            ? [unit, !owesNow && standingWords(lease, today)].filter(Boolean).join('. ')
            : next
              ? t`${moveInWords(next, today)}.`
              : t`Nobody lives here right now.`}
        </p>
      )}
      <ul>
        {needs.map((need) => {
          const { name, about } = needInCard(need, room, today);
          return (
            <li key={need.id} id={`need-${need.id}`} className="room-need">
              <Thing name={THING_OF[need.kind]} size={46} />
              <p>
                <span className="name">{name}</span>
                <span className="soft">{about}</span>
              </p>
              <div className="room-do">
                {canWrite ? (
                  <NeedAction
                    need={need}
                    clusterId={property.clusterId}
                    propertyId={property.id}
                    today={today}
                    isAsked
                    onFinish={setDone}
                  />
                ) : need.kind === 'receipt' ? null : (
                  <Link className="text-button" to={needPath(need, property.id)}>{t`See it`}</Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {done && (
        <p role="status">
          {done.words}.{' '}
          {done.undo && (
            <button
              type="button"
              className="text-button"
              disabled={undo.isBusy}
              onClick={() => undo.run(done)}
            >{t`Undo`}</button>
          )}
        </p>
      )}
      <Problem error={undo.error} />
      {room !== null && (
        <p className="room-links">
          {link && <Link className="text-button" to={`/leases/${link.id}`}>{t`See the lease`}</Link>}
          {!link && canWrite && (
            <>
              <Link
                className="text-button"
                to={newListingPath(property.id, room.name === null ? null : room.id)}
              >{t`Find a tenant`}</Link>
              <Link
                className="text-button"
                to={newLeasePath(property.id, room.name === null ? null : room.id)}
              >{t`Add the lease`}</Link>
            </>
          )}
        </p>
      )}
    </section>
  );
}
