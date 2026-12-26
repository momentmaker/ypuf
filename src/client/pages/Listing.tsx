import { type FormEvent, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { unitWords } from '../../shared/buildings.ts';
import { localDate } from '../../shared/format.ts';
import { listingWording } from '../../shared/listings.ts';
import type { ListingDetail, ListingStatus, PropertyWithOwners } from '../../shared/records.ts';
import { say, t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { newLeasePath } from '../links.ts';
import { listingFields, type TypedListing, typedListing, withTyped } from '../listings.ts';
import { houseOf, nameOf } from '../properties.ts';
import { tx } from '../rich.tsx';
import { Applications } from '../ui/Applications.tsx';
import { Confirm } from '../ui/Confirm.tsx';
import { Problem } from '../ui/Field.tsx';
import { ListingForm } from '../ui/ListingForm.tsx';
import { ListingPhotos } from '../ui/ListingPhotos.tsx';
import { ListingPosts } from '../ui/ListingPosts.tsx';
import { ListingPreview, WordingNotes } from '../ui/ListingPreview.tsx';
import { PostIt } from '../ui/PostIt.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { YardSignSection } from '../ui/YardSignSection.tsx';
import { Failed } from './Failed.tsx';

export function ListingPage() {
  const { listingId = '' } = useParams();
  const { data: listing, error, reload } = useRead('get_listing', { listingId });
  const propertyId = listing?.propertyId;
  const { data: property } = useRead('get_property', propertyId ? { propertyId } : null);
  if (listing && property) return <OneListing key={listing.id} listing={listing} property={property} />;
  return error ? <Failed error={error} onRetry={reload} /> : <Page title={t`Listing`}>{null}</Page>;
}

function OneListing({ listing, property }: { listing: ListingDetail; property: PropertyWithOwners }) {
  const { canWrite } = useRole(listing.clusterId);
  const today = localDate(new Date());
  const [typed, setTyped] = useState(() => typedListing(listing));
  const preview = withTyped(listing, typed, property.units);
  const isSaved = JSON.stringify(typed) === JSON.stringify(typedListing(listing));
  const name = [nameOf(property), listing.unit && unitWords(listing.unit)].filter(Boolean).join(t`, `);
  return (
    <Page
      title={name}
      subtitle={t`For rent in ${property.city}, ${property.state}`}
      back={{ to: '/listings', label: t`Listings` }}
      house={houseOf(property)}
      isAwake={listing.gaps.some(({ isNeeded }) => isNeeded)}
    >
      {canWrite && <Applications listing={listing} today={today} />}
      {canWrite && <Gaps listing={listing} propertyId={property.id} />}
      <div className="columns listing">
        {canWrite && (
          <Words listing={listing} property={property} typed={typed} onType={setTyped} isSaved={isSaved} />
        )}
        <Section title={t`How it reads`}>
          <ListingPreview listing={preview} today={today} />
          {canWrite && <WordingNotes wording={listingWording(preview)} />}
        </Section>
      </div>
      <ListingPhotos listing={listing} canWrite={canWrite} />
      {canWrite && listing.status !== 'closed' && <YardSignSection listing={listing} />}
      {canWrite && listing.status !== 'closed' && <PostIt listing={listing} isSaved={isSaved} />}
      <ListingPosts listing={listing} canWrite={canWrite} today={today} />
      {canWrite && <Finish listing={listing} name={name} />}
    </Page>
  );
}

const GAPS_TITLE: Record<ListingStatus, string> = {
  draft: t`Before it goes up`,
  posted: t`Worth fixing`,
  closed: t`One more thing`,
};

function Gaps({ listing, propertyId }: { listing: ListingDetail; propertyId: string }) {
  const linkTo = (field: string) =>
    field === 'place' ? `/properties/${propertyId}/edit` : `#listing-${field}`;
  const needed = listing.gaps.filter(({ isNeeded }) => isNeeded);
  const better = listing.gaps.filter(({ isNeeded }) => !isNeeded);
  if (listing.status !== 'draft' && listing.gaps.length === 0) return null;
  return (
    <Section title={GAPS_TITLE[listing.status]}>
      {listing.status === 'draft' && needed.length === 0 && <p>{t`Everything a site asks for is here.`}</p>}
      <ul className="gaps">
        {needed.map(({ field, text }) => (
          <li key={text}>
            <a href={linkTo(field)}>{say(text)}</a>
          </li>
        ))}
      </ul>
      {better.length > 0 && (
        <details className="more">
          <summary>
            {tx`${better.length === 1 ? t`1 thing` : t`${better.length} things`} would make it better`}
          </summary>
          <ul className="gaps">
            {better.map(({ field, text }) => (
              <li key={text}>
                <a href={linkTo(field)}>{say(text)}</a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

interface WordsProps {
  listing: ListingDetail;
  property: PropertyWithOwners;
  typed: TypedListing;
  onType: (typed: TypedListing) => void;
  isSaved: boolean;
}

function Words({ listing, property, typed, onType, isSaved }: WordsProps) {
  const save = useAction(() => op('update_listing', { listingId: listing.id, ...listingFields(typed) }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <Section title={t`What it says`}>
      <form onSubmit={submit}>
        <ListingForm typed={typed} onType={onType} units={property.units} />
        <div className="save-bar">
          <button type="submit" className="button" disabled={save.isBusy || isSaved}>
            {save.isBusy ? t`Saving…` : isSaved ? t`Saved` : t`Save`}
          </button>
          <Problem error={save.error} />
        </div>
      </form>
    </Section>
  );
}

function Finish({ listing, name }: { listing: ListingDetail; name: string }) {
  const { id: listingId, status } = listing;
  const navigate = useNavigate();
  const isClosed = status === 'closed';
  const change = useAction(() => op('update_listing', { listingId, status: isClosed ? 'draft' : 'closed' }));
  return (
    <Section title={isClosed ? t`Empty again?` : t`Rented?`}>
      <p>
        {isClosed
          ? t`Open this listing again, and change what’s different.`
          : t`Close the listing. It stays here for next time, and comes off the sign in the yard.`}
      </p>
      {isClosed && (
        <p>{tx`Or is someone moving in? ${<Link to={newLeasePath(listing.propertyId, listing.unitId)}>{t`Add the lease`}</Link>}.`}</p>
      )}
      <div className="form-actions after">
        <button type="button" className="button quiet" disabled={change.isBusy} onClick={() => change.run()}>
          {isClosed ? t`Open it again` : t`It’s rented`}
        </button>
        <Confirm
          label={t`Delete this listing`}
          question={t`Delete the listing for ${name}?`}
          yes={t`Delete it`}
          onYes={async () => {
            await op('delete_listing', { listingId });
            navigate('/listings', { replace: true });
          }}
        >{t`The words and where it was posted will be gone for good. The photos stay with the property. Nothing is taken down from other sites.`}</Confirm>
      </div>
      <Problem error={change.error} />
    </Section>
  );
}
