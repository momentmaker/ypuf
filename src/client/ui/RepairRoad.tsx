import type { CSSProperties, ReactNode } from 'react';
import { dayName, dayOf } from '../../shared/format.ts';
import type { House } from '../../shared/house.ts';
import type { Repair } from '../../shared/repairs.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { repairThing } from '../pictures.ts';
import {
  AT_DONE,
  AT_VISIT,
  contactLink,
  needsOwner,
  nextStep,
  phoneLink,
  progressOf,
  toldWords,
  wayThere,
} from '../repairs.ts';
import { HouseOnLot } from '../street/Lot.tsx';
import { Van } from '../street/outside.tsx';
import { useSky } from '../street/SkyProvider.tsx';
import { DayTile } from './DayTile.tsx';
import { Problem } from './Field.tsx';
import './repair-road.css';
import { Thing } from './Thing.tsx';

interface RoadThereProps {
  repair: Repair;
  house: House;
  today: string;
}

/** The horizon is the road from what broke to the house, with the van wherever it is by now. The stops say it in words. */
export function RoadThere({ repair, house, today }: RoadThereProps) {
  const { scheduledOn, status } = repair;
  const { season } = useSky();
  const isDone = status === 'done';
  const way = isDone ? null : wayThere(repair, today);
  const van = isDone ? 'drove-off' : way === null ? 'not-there' : '';
  return (
    <div className={`road-there ${van}`} aria-hidden="true">
      <span>
        <Thing name={repairThing(repair)} />
      </span>
      <span>
        {hasVisit(repair) && (
          <span className="day-sign">
            {scheduledOn ? <DayTile day={scheduledOn} today={today} /> : <span className="no-day" />}
          </span>
        )}
      </span>
      <span className={needsOwner(repair) ? '' : 'off'}>
        <HouseOnLot house={{ ...house, trees: 'none' }} season={season} />
      </span>
      <svg
        aria-hidden="true"
        className="van-lane"
        style={{ '--way': way ?? 0 } as CSSProperties}
        viewBox="0 0 104 60"
      >
        <g transform="translate(-20 30)">
          <Van />
        </g>
      </svg>
    </div>
  );
}

/** It got fixed without anybody coming, or nobody wrote that down. */
const hasVisit = ({ status, scheduledOn, vendor }: Repair) =>
  status !== 'done' || scheduledOn !== null || vendor !== null;

interface StopsProps extends Omit<RoadThereProps, 'house'> {
  canWrite: boolean;
  /** Which form is open below, so nothing leads to it twice. */
  open: string | null;
  onOpen: (form: typeof AT_VISIT | typeof AT_DONE) => void;
}

/** What the road shows, and the one thing to do at each stop. */
export function Stops({ repair, today, canWrite, open, onOpen }: StopsProps) {
  const isDone = repair.status === 'done';
  const step = canWrite ? nextStep(repair, today) : null;
  const look = (name: typeof step) => (step === name ? 'button' : 'text-button');
  return (
    <ol className="stops">
      <Told repair={repair} today={today} look={look('see')} canWrite={canWrite} />
      {hasVisit(repair) && (
        <Visit repair={repair} today={today}>
          {canWrite && !isDone && open !== AT_VISIT && (
            <button type="button" className={look('visit')} onClick={() => onOpen(AT_VISIT)}>
              {repair.scheduledOn === null ? t`Set a day` : t`Change`}
              {repair.scheduledOn !== null && <span className="unseen"> {t`when they come`}</span>}
            </button>
          )}
        </Visit>
      )}
      {isDone ? (
        <li>
          <p className="name">{progressOf(repair, today).words}</p>
        </li>
      ) : (
        <li>
          <p className="name">{t`Not fixed yet`}</p>
          {canWrite && open !== AT_DONE && (
            <span className="stop-do">
              <button
                type="button"
                className={look('done')}
                onClick={() => onOpen(AT_DONE)}
              >{t`Mark as done`}</button>
            </span>
          )}
        </li>
      )}
    </ol>
  );
}

interface ToldProps extends Pick<StopsProps, 'repair' | 'today' | 'canWrite'> {
  look: string;
}

function Told({ repair, today, look, canWrite }: ToldProps) {
  const { id: repairId, reportedBy, reportedContact, isFromSticker, isUnseen, createdAt } = repair;
  const see = useAction(() => op('update_repair', { repairId, isSeen: true }));
  const link = reportedContact && contactLink(reportedContact);
  const day = dayName(dayOf(createdAt), today);
  return (
    <li>
      <div>
        <p className="name">{toldWords(repair)}</p>
        <p className="soft">{reportedBy && isFromSticker ? t`${day}, with the sticker` : day}</p>
        {reportedContact && (
          <p className="soft">{link ? <a href={link}>{reportedContact}</a> : reportedContact}</p>
        )}
      </div>
      {isUnseen && canWrite && (
        <span className="stop-do">
          <button type="button" className={look} disabled={see.isBusy} onClick={() => see.run()}>
            {see.isBusy ? t`Saving…` : t`Got it`}
          </button>
        </span>
      )}
      <Problem error={see.error} />
    </li>
  );
}

interface VisitProps extends Pick<StopsProps, 'repair' | 'today'> {
  children: ReactNode;
}

function Visit({ repair, today, children }: VisitProps) {
  const { clusterId, vendorId, vendor, scheduledOn, arrival, status } = repair;
  const { data: vendors } = useRead('list_vendors', { clusterId });
  const phone = vendors?.find(({ id }) => id === vendorId)?.phone;
  const { words, isLate } = progressOf(repair, today);
  return (
    <li>
      <div>
        <p className={isLate ? 'late' : 'name'}>{status === 'done' ? (vendor ?? t`Somebody came`) : words}</p>
        {scheduledOn && arrival && <p className="soft">{arrival}</p>}
        {isLate && <p className="soft">{t`Did they fix it?`}</p>}
        {scheduledOn === null && vendor && status !== 'done' && (
          <p className="soft">{t`You picked ${vendor}`}</p>
        )}
      </div>
      <span className="stop-do">
        {phone && (
          <a className="text-button" href={phoneLink(phone)}>
            {phone}
          </a>
        )}
        {children}
      </span>
    </li>
  );
}
