import { listOf } from '../../shared/format.ts';
import { type ListingWording, listingAddress, listingFacts, listingWording } from '../../shared/listings.ts';
import type { Listing } from '../../shared/records.ts';
import { say, t } from '../../shared/translate.ts';
import { WORDING_NOTE } from '../../shared/wording.ts';
import { markFlags } from '../listings.ts';
import { tx } from '../rich.tsx';
import { FileThumb } from './FileThumb.tsx';

export function ListingPreview({ listing, today }: { listing: Listing; today: string }) {
  const [first] = listing.photos;
  const wording = listingWording(listing);
  const [rent, ...facts] = listingFacts(listing, today);
  const hasRent = rent?.label === 'Rent';
  return (
    <article className="listing-preview">
      {first && <FileThumb file={{ ...first, kind: 'photo' }} alt={t`The first photo`} />}
      <h3>
        {listing.headline ? (
          <Marked text={listing.headline} flags={wording.filter(({ field }) => field === 'headline')} />
        ) : (
          <span className="soft">{t`Your headline`}</span>
        )}
      </h3>
      {hasRent && <p className="rent">{rent.value}</p>}
      <p className="soft">{listingAddress(listing)}</p>
      <p className="description">
        {listing.description ? (
          <Marked text={listing.description} flags={wording.filter(({ field }) => field === 'description')} />
        ) : (
          <span className="soft">{t`Your description`}</span>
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
  const byReason = [...Map.groupBy(wording, ({ why }) => why)];
  return (
    <div className="wording">
      <ul className="rows" aria-live="polite">
        {byReason.map(([why, flags]) => {
          const [first] = flags;
          return (
            <li key={why}>
              <p className="name">
                {first?.level === 'change' ? t`Change` : t`Look at`}{' '}
                {listOf([...new Set(flags.map(({ words }) => `“${words}”`))])}
              </p>
              <p>
                {say(why)} <a href={first?.source} target="_blank" rel="noreferrer">{t`See the rule`}</a>
              </p>
              <p className="soft">{tx`Instead: ${say(first?.instead ?? '')}`}</p>
            </li>
          );
        })}
      </ul>
      <p className="hint">{WORDING_NOTE}</p>
    </div>
  );
}
