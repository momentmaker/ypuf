import { Link } from 'react-router';
import type { PropertyWithOwners } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { nameOf } from '../properties.ts';
import { Problem } from './Field.tsx';
import { ListingRows } from './ListingRows.tsx';
import { Section } from './Section.tsx';

interface ForRentProps {
  property: PropertyWithOwners;
  canWrite: boolean;
}

/** The property's listings, on its own page. */
export function ForRent({ property, canWrite }: ForRentProps) {
  const { id: propertyId, clusterId } = property;
  const { data: listings, error } = useRead('list_listings', { clusterId, propertyId });
  return (
    <Section
      id="for-rent"
      title={t`For rent`}
      action={
        canWrite && (
          <Link className="text-button" to={`/listings?for=${propertyId}`}>{t`Write a listing`}</Link>
        )
      }
    >
      <Problem error={error} />
      {listings?.length === 0 && (
        <p className="nothing">{t`When it’s empty, write the ad here, and your AI can help you post it.`}</p>
      )}
      {listings && <ListingRows listings={listings} nameFor={() => nameOf(property)} />}
    </Section>
  );
}
