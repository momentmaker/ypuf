import { Link } from 'react-router';
import { unitWords } from '../../shared/buildings.ts';
import { dollars } from '../../shared/money.ts';
import type { Repair } from '../../shared/repairs.ts';
import { t } from '../../shared/translate.ts';
import { needsOwner, progressOf } from '../repairs.ts';
import { LitWindow } from './Icon.tsx';

interface RepairRowsProps {
  repairs: Repair[];
  today: string;
  /** What to call each property. Leave out where they are all at the same one. */
  nameFor?: (propertyId: string) => string | undefined;
}

export function RepairRows({ repairs, today, nameFor }: RepairRowsProps) {
  return (
    <ul className="rows">
      {repairs.map((repair) => {
        const { words, isLate } = progressOf(repair, today);
        const place = [
          nameFor?.(repair.propertyId),
          repair.unit !== null && unitWords(repair.unit),
          repair.isUnseen && (repair.reportedBy ? t`from ${repair.reportedBy}` : t`new report`),
        ];
        return (
          <li key={repair.id} className="row">
            {needsOwner(repair) && <LitWindow />}
            <span className="grow">
              <Link to={`/repairs/${repair.id}`} className="name">
                {repair.title}
              </Link>
              <span className="soft">{place.filter(Boolean).join(', ')}</span>
            </span>
            <span className={isLate ? 'late' : 'soft'}>{words}</span>
            {repair.cost !== null && <span className="number">{dollars(repair.cost)}</span>}
          </li>
        );
      })}
    </ul>
  );
}
