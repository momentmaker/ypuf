import { Link } from 'react-router';
import { unitWords } from '../../shared/buildings.ts';
import { toCents } from '../../shared/money.ts';
import type { Lease, PropertyWithOwners } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { newLeasePath, newListingPath } from '../links.ts';
import { hasLeft, leavingWords, namesOf, standingWords } from '../rent.ts';
import { Problem } from './Field.tsx';
import { LitWindow } from './Icon.tsx';
import { Section } from './Section.tsx';

/** Whoever left may still owe something. */
function livingWords(lease: Lease, today: string): string {
  if (!hasLeft(lease, today)) return standingWords(lease, today);
  return toCents(lease.balance) > 0 ? t`Moved out. ${standingWords(lease, today)}` : t`Moved out`;
}

interface RentingProps {
  property: PropertyWithOwners;
  today: string;
  canWrite: boolean;
}

/** Who lives at a property, unit by unit. */
export function Renting({ property, today, canWrite }: RentingProps) {
  const { id: propertyId, clusterId, units, kind } = property;
  const { data: leases, error } = useRead('list_leases', { clusterId, propertyId, today });
  if (kind === 'land') return null;
  const isTaken = (unitId: string | null) =>
    leases?.some((lease) => !hasLeft(lease, today) && (lease.unitId === null || lease.unitId === unitId)) ??
    true;
  const empty = (units.length === 0 ? [null] : units).filter((unit) => !isTaken(unit?.id ?? null));
  return (
    <Section title={t`Renting`}>
      <Problem error={error} />
      <ul className="rows">
        {leases?.map((lease) => (
          <li key={lease.id} className="row">
            {lease.isLate && <LitWindow />}
            <span className="grow">
              <Link to={`/leases/${lease.id}`} className="name">
                {namesOf(lease.tenants)}
              </Link>
              <span className="soft">
                {lease.unit !== null && `${unitWords(lease.unit)}. `}
                {livingWords(lease, today)}
                {leavingWords(lease, today)}
              </span>
            </span>
          </li>
        ))}
        {empty.map((unit) => (
          <li key={unit?.id ?? 'whole'} className="row">
            <span className="grow">
              <span className="name">{unit === null ? t`No lease yet` : unitWords(unit.name)}</span>
              {unit !== null && <span className="soft">{t`No lease yet`}</span>}
            </span>
            {canWrite && (
              <span className="row-actions">
                <Link
                  className="text-button"
                  to={newListingPath(propertyId, unit?.id ?? null)}
                >{t`Find a tenant`}</Link>
                <Link
                  className="text-button"
                  to={newLeasePath(propertyId, unit?.id ?? null)}
                >{t`Add the lease`}</Link>
              </span>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
