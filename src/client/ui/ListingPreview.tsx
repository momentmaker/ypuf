import { type ListingWording, listingAddress, listingFacts, listingWording } from '../../shared/listings.ts';
import type { Listing } from '../../shared/records.ts';
import { WORDING_NOTE } from '../../shared/wording.ts';
import { markFlags } from '../listings.ts';
import { FileThumb } from './FileThumb.tsx';

export function ListingPreview({ listing, today }: { listing: Listing; today: string }) {
  const [first] = listing.photos;
  const wording = listingWording(listing);
  const [rent, ...facts] = listingFacts(listing, today);
  const hasRent = rent?.label === 'Rent';
  return (
    <article className="listing-preview">
      {first && <FileThumb file={{ ...first, kind: 'photo' }} alt="The first photo" />}
      <h3>
        {listing.headline ? (
          <Marked text={listing.headline} flags={wording.filter(({ field }) => field === 'headline')} />
        ) : (
          <span className="soft">Your headline</span>
        )}
      </h3>
      {hasRent && <p className="rent">{rent.value}</p>}
      <p className="soft">{listingAddress(listing)}</p>
      <p className="description">
        {listing.description ? (
          <Marked text={listing.description} flags={wording.filter(({ field }) => field === 'description')} />
        ) : (
          <span className="soft">Your description</span>
        )}
      </p>
      <dl className="facts">
        {(hasRent || !rent ? facts : [rent, ...facts]).map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

function Marked({ text, flags }: { text: string; flags: ListingWording[] }) {
  return markFlags(text, flags).map(({ start, text: words, flag }) =>
    flag ? <mark key={start}>{words}</mark> : <span key={start}>{words}</span>,
  );
}

/** Says what is wrong with the marked words, and always that it can't promise anything. */
export function WordingNotes({ wording }: { wording: ListingWording[] }) {
  return (
    <div className="wording">
      <ul className="rows" aria-live="polite">
        {wording.map(({ field, start, words, level, why, instead, source }) => (
          <li key={`${field} ${start}`} className="row">
            <span className="grow">
              <span className="name">
                {level === 'change' ? 'Change' : 'Look at'} “{words}”
              </span>
              <span>{why}</span> <span>{instead}</span>{' '}
              <a href={source} target="_blank" rel="noreferrer">
                The rule
              </a>
            </span>
          </li>
        ))}
      </ul>
      <p className="hint">{WORDING_NOTE}</p>
    </div>
  );
}
