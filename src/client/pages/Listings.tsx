import { type FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { type Application, applicantNames, timesTheRent } from '../../shared/applying.ts';
import { unitWords } from '../../shared/buildings.ts';
import { deadline, localDate } from '../../shared/format.ts';
import type { HomeProperty } from '../../shared/home.ts';
import type { ListingDetail } from '../../shared/records.ts';
import { roleAllows } from '../../shared/roles.ts';
import { plural, t } from '../../shared/translate.ts';
import { useAccount, useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead, useReadEach } from '../data.ts';
import { adsHeading } from '../headings.ts';
import { openAds, statusWords } from '../listings.ts';
import { nameOf, useHomes } from '../properties.ts';
import { DrawnRow, DrawnRows } from '../ui/DrawnRow.tsx';
import { Field, Problem } from '../ui/Field.tsx';
import { FileThumb } from '../ui/FileThumb.tsx';
import { Fold, Folds } from '../ui/Fold.tsx';
import { ListingRows } from '../ui/ListingRows.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import { Page } from '../ui/Shell.tsx';
import { Thing } from '../ui/Thing.tsx';
import { UnitSelect } from '../ui/UnitSelect.tsx';
import './listings.css';

export function ListingsPage() {
  const { clusters } = useAccount();
  const { homes, error } = useHomes();
  const [params, setParams] = useSearchParams();
  const reads = useReadEach(
    'list_listings',
    clusters.map(({ id }) => ({ clusterId: id })),
  );
  const rentable = homes?.filter(({ role }) => roleAllows(role, 'manager')) ?? [];
  const chosen = params.get('for');
  const start = (propertyId: string) => setParams({ for: propertyId }, { replace: true });
  const areLoaded = homes !== undefined && reads.every(({ data }) => data !== undefined);
  const listings = reads.flatMap(({ data }) => data ?? []);
  const open = openAds(listings);
  const only = areLoaded && open.length === 1 ? open[0] : undefined;
  const closed = listings.filter((one) => !open.includes(one));
  const homeNameOf = ({ propertyId, place }: ListingDetail): string =>
    nameOf(homes?.find(({ id }) => id === propertyId) ?? { street: place.street, nickname: null });
  const nameFor = (listing: ListingDetail): string =>
    [homeNameOf(listing), listing.unit && unitWords(listing.unit)].filter(Boolean).join(t`, `);
  return (
    <Page
      title={t`For rent`}
      heading={areLoaded ? adsHeading(listings, nameFor) : undefined}
      subtitle={only && statusWords(only)}
    >
      <NotLoaded reads={[{ error }, ...reads]} />
      {open.map((listing) => (
        <Ad key={listing.id} listing={listing} name={only ? null : nameFor(listing)} />
      ))}
      {rentable.length > 0 && chosen === null && (
        <p className="after">
          <button
            type="button"
            className={open.length === 0 ? 'button' : 'button quiet'}
            onClick={() => start(rentable[0]?.id ?? '')}
          >{t`Write a listing`}</button>
        </p>
      )}
      {rentable.length > 0 && chosen !== null && (
        <NewListing
          homes={rentable}
          chosen={rentable.find(({ id }) => id === chosen) ?? rentable[0]}
          startUnit={params.get('unit')}
          onChoose={start}
          onCancel={() => setParams({}, { replace: true })}
        />
      )}
      {closed.length > 0 && (
        <div className="after-section">
          <Folds>
            <Fold title={t`Earlier ads`} answer={plural(closed.length, 'ad')}>
              <ListingRows listings={closed} nameFor={homeNameOf} />
            </Fold>
          </Folds>
        </div>
      )}
    </Page>
  );
}

interface AdProps {
  listing: ListingDetail;
  /** Null when the top of the page says it already. */
  name: string | null;
}

/** One home for rent: who wants it, and what the ad shows. */
function Ad({ listing, name }: AdProps) {
  const { id: listingId, clusterId, photos } = listing;
  const { canWrite } = useRole(clusterId);
  const read = useRead('list_applications', canWrite ? { clusterId, listingId } : null);
  const asking = read.data?.filter(({ status, isPast }) => status === 'waiting' && !isPast) ?? [];
  const today = localDate(new Date());
  return (
    <section className="section ad">
      {name !== null && (
        <>
          <h2>
            <Link to={`/listings/${listingId}`}>{name}</Link>
          </h2>
          <p className="soft">{statusWords(listing)}</p>
        </>
      )}
      <NotLoaded reads={[read]} />
      <DrawnRows>
        {asking.map((application) => (
          <Asking key={application.id} application={application} today={today} />
        ))}
      </DrawnRows>
      <Link to={`/listings/${listingId}`} className="ad-photos">
        <span className="unseen">{t`Open the ad`}</span>
        {photos.length === 0 ? (
          <span className="button quiet">{t`Finish the ad`}</span>
        ) : (
          photos.slice(0, MOST_PHOTOS).map((photo) => <FileThumb key={photo.id} file={photo} />)
        )}
      </Link>
    </section>
  );
}

const MOST_PHOTOS = 4;

/** The numbers next to the owner's rules, in the order they came. Whether somebody is good enough is never said here. */
function Asking({ application, today }: { application: Application; today: string }) {
  const { id, applicants, turn, answerBy, income, terms, group } = application;
  const times = income === null ? null : timesTheRent(income, terms.rent);
  const waiting = applicants.filter(({ signedAt }) => signedAt === null);
  return (
    <DrawnRow
      picture={<Thing name="person" />}
      name={<Link to={`/applications/${id}`}>{applicantNames(applicants)}</Link>}
      about={
        turn === null
          ? t`Waiting for ${applicantNames(waiting)}`
          : [times !== null && t`${times} times the rent`, group.pets ?? t`No pets`]
              .filter(Boolean)
              .join(t`. `)
      }
      side={
        turn !== null &&
        answerBy !== null && (
          <>
            <span className="soft">{t`Answer ${deadline(answerBy, today)}`}</span>
            <Link
              to={`/applications/${id}`}
              className={turn === 1 ? 'do' : 'button quiet'}
            >{t`Read it`}</Link>
          </>
        )
      }
    />
  );
}

interface NewListingProps {
  homes: HomeProperty[];
  chosen: HomeProperty | undefined;
  startUnit: string | null;
  onChoose: (propertyId: string) => void;
  onCancel: () => void;
}

function NewListing({ homes, chosen, startUnit, onChoose, onCancel }: NewListingProps) {
  const navigate = useNavigate();
  const [unitId, setUnitId] = useState(startUnit);
  const propertyId = chosen?.id;
  const { data: property } = useRead('get_property', chosen?.unitCount ? { propertyId } : null);
  const create = useAction(async () => {
    const { id } = await op('create_listing', { propertyId, unitId });
    navigate(`/listings/${id}`);
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void create.run();
  };
  return (
    <form className="inline-form new-listing" onSubmit={submit}>
      <Field label={t`Which place?`}>
        {(ids) => (
          <select
            {...ids}
            value={propertyId}
            onChange={(event) => {
              setUnitId(null);
              onChoose(event.target.value);
            }}
          >
            {homes.map((home) => (
              <option key={home.id} value={home.id}>
                {nameOf(home)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <UnitSelect
        units={property?.units ?? []}
        value={unitId}
        onChange={setUnitId}
        whole={t`The whole place`}
      />
      <div className="form-actions">
        <button type="submit" className="button" disabled={create.isBusy}>
          {create.isBusy ? t`One moment…` : t`Start writing`}
        </button>
        <button type="button" className="text-button" onClick={onCancel}>{t`Cancel`}</button>
      </div>
      <Problem error={create.error} />
    </form>
  );
}
