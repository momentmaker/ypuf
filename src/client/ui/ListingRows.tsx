import { Link } from 'react-router';
import { unitWords } from '../../shared/buildings.ts';
import { wholeDollars } from '../../shared/listings.ts';
import type { ListingDetail } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { statusWords } from '../listings.ts';
import { FileThumb } from './FileThumb.tsx';
import { Icon } from './Icon.tsx';

interface ListingRowsProps {
  listings: ListingDetail[];
  /** What to call the place. */
  nameFor: (listing: ListingDetail) => string;
}

export function ListingRows({ listings, nameFor }: ListingRowsProps) {
  return (
    <ul className="rows listing-rows">
      {listings.map((listing) => {
        const [first] = listing.photos;
        return (
          <li key={listing.id} className="row">
            {first ? (
              <FileThumb file={{ ...first, kind: 'photo' }} />
            ) : (
              <span className="thumb">
                <Icon name="listings" size={26} />
              </span>
            )}
            <span className="grow">
              <Link to={`/listings/${listing.id}`} className="name">
                {[nameFor(listing), listing.unit && unitWords(listing.unit)].filter(Boolean).join(t`, `)}
              </Link>
              <span className="soft">{statusWords(listing)}</span>
            </span>
            {listing.rent && <span className="number">{wholeDollars(listing.rent)}</span>}
          </li>
        );
      })}
    </ul>
  );
}
