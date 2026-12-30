import { Link } from 'react-router';
import { unitWords } from '../../shared/buildings.ts';
import { dollars } from '../../shared/money.ts';
import type { Repair } from '../../shared/repairs.ts';
import { known, t } from '../../shared/translate.ts';
import { repairThing } from '../pictures.ts';
import { AT_DONE, AT_VISIT, needsOwner, progressOf, wayThere } from '../repairs.ts';
import { Amount, DrawnRow, DrawnRows } from './DrawnRow.tsx';
import { Icon } from './Icon.tsx';
import { Road } from './Road.tsx';
import { Thing } from './Thing.tsx';

interface RepairRowsProps {
  repairs: Repair[];
  today: string;
  canWrite: boolean;
  /** What to call each property. Leave out where they are all at the same one. */
  nameFor?: (propertyId: string) => string | undefined;
}

export function RepairRows({ repairs, today, canWrite, nameFor }: RepairRowsProps) {
  return (
    <DrawnRows>
      {repairs.map((repair) => {
        const { words, isLate } = progressOf(repair, today);
        const place = [
          nameFor?.(repair.propertyId),
          repair.unit !== null && unitWords(repair.unit),
          repair.isUnseen && (repair.reportedBy ? t`from ${repair.reportedBy}` : t`new report`),
        ].filter(Boolean);
        const isDone = repair.status === 'done';
        return (
          <DrawnRow
            key={repair.id}
            picture={<Thing name={repairThing(repair)} />}
            name={<Link to={`/repairs/${repair.id}`}>{known(repair.title)}</Link>}
            about={
              <>
                {place.length > 0 && t`${place.join(t`, `)}. `}
                <span className={isLate ? 'late' : undefined}>{words}</span>
              </>
            }
            middle={!isDone && <Road way={wayThere(repair, today)} />}
            side={
              isDone
                ? repair.cost !== null && <Amount>{dollars(repair.cost)}</Amount>
                : canWrite && <NextStep repair={repair} today={today} />
            }
          />
        );
      })}
    </DrawnRows>
  );
}

/** Nothing while somebody is on the way. */
function NextStep({ repair, today }: { repair: Repair; today: string }) {
  const { id, scheduledOn } = repair;
  const looks = needsOwner(repair) ? 'do' : 'button quiet';
  if (scheduledOn === null) {
    return (
      <Link to={`/repairs/${id}#${AT_VISIT}`} className={looks}>
        <Icon name="phone" size={18} />
        {t`Send somebody`}
      </Link>
    );
  }
  if (scheduledOn > today) return null;
  return (
    <Link to={`/repairs/${id}#${AT_DONE}`} className={looks}>
      <Icon name="check" size={18} />
      {t`It’s done`}
    </Link>
  );
}
