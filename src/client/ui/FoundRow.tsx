import { Link } from 'react-router';
import { dayName, localDate } from '../../shared/format.ts';
import { dollars } from '../../shared/money.ts';
import type { Found, FoundKind } from '../../shared/search.ts';
import { known, t } from '../../shared/translate.ts';
import { expensesPath } from '../links.ts';
import { fileUrl } from './FileThumb.tsx';
import { Icon } from './Icon.tsx';
import type { IconName } from './icon-paths.ts';

export const KINDS: Record<FoundKind, { title: string; icon: IconName }> = {
  property: { title: t`Rentals`, icon: 'properties' },
  lease: { title: t`Tenants`, icon: 'rent' },
  expense: { title: t`Expenses`, icon: 'expenses' },
  bill: { title: t`Bills`, icon: 'bills' },
  repair: { title: t`Repairs`, icon: 'repairs' },
  equipment: { title: t`House book`, icon: 'properties' },
  vendor: { title: t`People you call`, icon: 'repairs' },
  listing: { title: t`For rent`, icon: 'listings' },
  file: { title: t`Photos and papers`, icon: 'files' },
};

function pathTo({ kind, id, clusterId, propertyId, on }: Found): string {
  if (kind === 'equipment') return `/properties/${propertyId}#book`;
  if (kind === 'property') return `/properties/${id}`;
  if (kind === 'lease') return `/leases/${id}`;
  if (kind === 'expense') {
    return expensesPath({ cluster: clusterId, year: Number(on?.slice(0, 4)), expense: id });
  }
  if (kind === 'bill') return `/bills?${new URLSearchParams({ cluster: clusterId })}`;
  if (kind === 'repair') return `/repairs/${id}`;
  if (kind === 'vendor') return `/repairs?${new URLSearchParams({ cluster: clusterId })}#people`;
  if (kind === 'listing') return `/listings/${id}`;
  return fileUrl(id);
}

function aboutIt({ kind, detail, place, on }: Found): string {
  const today = localDate(new Date());
  const day = on === null ? null : dayName(on, today);
  const when = day && (kind === 'lease' ? t`since ${day}` : kind === 'bill' ? t`due ${day}` : day);
  return [detail, place, when].filter(Boolean).join(t`, `);
}

/** Something that a search found. A paper opens beside the page, and everything else in its place. */
export function FoundRow({ one, onOpen }: { one: Found; onOpen?: () => void }) {
  return (
    <li className="row">
      <Icon name={KINDS[one.kind].icon} />
      <span className="grow">
        {one.kind === 'file' ? (
          <a href={pathTo(one)} className="name" target="_blank" rel="noreferrer">
            {one.title}
          </a>
        ) : (
          <Link to={pathTo(one)} className="name" onClick={onOpen}>
            {known(one.title)}
          </Link>
        )}
        <span className="soft">{aboutIt(one)}</span>
      </span>
      {one.amount !== null && <span className="number">{dollars(one.amount)}</span>}
    </li>
  );
}
