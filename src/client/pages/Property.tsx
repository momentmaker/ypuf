import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { placeType, unitWords } from '../../shared/buildings.ts';
import type { Equipment } from '../../shared/equipment.ts';
import { dayName, listOf, localDate, wholeAmount } from '../../shared/format.ts';
import type { HomeProperty } from '../../shared/home.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import { needWords } from '../../shared/need-words.ts';
import { isAsking } from '../../shared/questions.ts';
import type { ListedFile, PropertySummary, PropertyWithOwners, Unit } from '../../shared/records.ts';
import type { PropertyTaxes } from '../../shared/taxes.ts';
import { plural, t } from '../../shared/translate.ts';
import { useRole } from '../account.tsx';
import {
  billsAnswer,
  countOfFiles,
  houseAnswer,
  moneyAnswer,
  rentalSentence,
  tenantsAnswer,
} from '../answers.ts';
import type { ApiError } from '../api.ts';
import { ENTER_AMOUNT } from '../bills.ts';
import { useAction, useRead } from '../data.ts';
import { expensesPath } from '../links.ts';
import { statusWords } from '../listings.ts';
import { houseOf, nameOf, useHomes, usePropertyNames } from '../properties.ts';
import { tx } from '../rich.tsx';
import { addUp, type SpendingRow } from '../spending.ts';
import { standingWords } from '../tax-words.ts';
import { Bills } from '../ui/Bills.tsx';
import { ExpenseTable } from '../ui/ExpenseTable.tsx';
import { Problem } from '../ui/Field.tsx';
import { Fold, Folds } from '../ui/Fold.tsx';
import '../ui/fold.css';
import { FileSection } from '../ui/FileSection.tsx';
import { ForRent } from '../ui/ForRent.tsx';
import { HouseBook } from '../ui/HouseBook.tsx';
import { LitWindow } from '../ui/Icon.tsx';
import { type Finished, NeedAction } from '../ui/NeedAction.tsx';
import { PropertyRepairs } from '../ui/PropertyRepairs.tsx';
import { Renting } from '../ui/Renting.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { SpendingHead } from '../ui/SpendingHead.tsx';
import { useWay, WaySwitch } from '../ui/WaySwitch.tsx';
import { WhatWentUp } from '../ui/WhatWentUp.tsx';
import { YearSteps } from '../ui/YearSteps.tsx';
import { kindOf } from '../uploads.ts';
import { Failed } from './Failed.tsx';

const LATEST = 5;

export function PropertyPage() {
  const { propertyId = '' } = useParams();
  const { data: property, error, reload } = useRead('get_property', { propertyId });
  const { homes } = useHomes();
  const { state: cameFrom } = useLocation() as { state: { from?: string } | null };
  const found = homes?.find(({ id }) => id === propertyId);
  // The street makes offers, where a wrong answer can be taken back.
  const home = found && { ...found, needs: found.needs.filter(({ kind }) => kind !== 'offer') };
  const place = property ?? home;
  if (!property && error) return <Failed error={error} onRetry={reload} />;
  if (!place) return <Page title={t`Property`}>{null}</Page>;
  const { street, city, state, zip, nickname } = place;
  return (
    <Page
      title={nameOf(place)}
      subtitle={`${nickname ? `${street}, ` : ''}${city}, ${state} ${zip}`}
      back={
        cameFrom?.from === 'street'
          ? { to: '/', label: t`Home`, state: { home: propertyId } }
          : { to: '/properties', label: t`Rentals`, state: { home: propertyId } }
      }
      house={houseOf(place)}
      homeId={propertyId}
      isAwake={home !== undefined && isAsking(home)}
    >
      {property && <Property key={propertyId} property={property} needs={home?.needs ?? []} />}
    </Page>
  );
}

function Property({ property, needs }: { property: PropertyWithOwners; needs: HomeProperty['needs'] }) {
  const { id, clusterId, units, kind } = property;
  const today = localDate(new Date());
  const { canWrite } = useRole(clusterId);
  const [params] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  const here = { clusterId, propertyId: id };
  const { data: leases } = useRead('list_leases', { ...here, today });
  const { data: earnings } = useRead('get_earnings', { clusterId, year, today });
  const { data: spending } = useRead('summarize_expenses', { clusterId, year });
  const { data: bills } = useRead('list_bills', here);
  const { data: repairs } = useRead('list_repairs', here);
  const { data: things } = useRead('list_equipment', here);
  const { data: files, error: filesError } = useRead('list_files', { ...here, ...PHOTOS_AND_PAPERS });
  const { data: listings } = useRead('list_listings', here);
  const { data: taxes } = useRead('get_tax_case', { propertyId: id, today });

  const isLand = kind === 'land';
  const renters = leases && { units, leases };
  const now = needs.filter(({ waitsUntil }) => waitsUntil === null);
  // A bill that waits is under Bills, and a lease has a page of its own.
  const later = needs.filter(({ kind, waitsUntil }) => kind === 'receipt' && waitsUntil !== null);
  const one = earnings?.properties.find(({ propertyId }) => propertyId === id);
  const summary = spending?.properties.find(({ propertyId }) => propertyId === id);
  const spent = summary
    ? addUp([summary.deductibleTotal, summary.improvementTotal, summary.principalTotal])
    : '0.00';
  const isForRent = listings !== undefined && listings.length > 0;
  const shown = files && ownFiles(files, things ?? []);
  const isInCounty = taxes && taxes.match !== 'no_data' && taxes.match !== 'not_covered';
  return (
    <>
      {renters && !isLand && <p className="sentence">{rentalSentence(renters, today)}</p>}
      <ToDo
        title={t`Needs you`}
        className="now"
        needs={now}
        property={property}
        today={today}
        canWrite={canWrite}
      />
      <Folds>
        {!isLand && (
          <Fold title={t`Tenants`} answer={renters ? tenantsAnswer(renters, today) : null}>
            <Renting property={property} today={today} canWrite={canWrite} />
          </Fold>
        )}
        <Fold
          title={t`Money`}
          answer={earnings && spending ? moneyAnswer(one, spent, year) : null}
          isOpenAtFirst={params.has('year')}
        >
          <Year property={property} />
          <WhatWentUp clusterId={clusterId} propertyId={id} />
          <ToDo
            id="receipts"
            title={t`Receipts for tax time`}
            needs={later}
            property={property}
            today={today}
            canWrite={canWrite}
          />
          <Latest property={property} today={today} canWrite={canWrite} />
        </Fold>
        <Fold
          title={t`Bills`}
          answer={bills ? billsAnswer(bills, today) : null}
          isOpenAtFirst={params.has(ENTER_AMOUNT)}
        >
          <Bills
            clusterId={clusterId}
            propertyId={id}
            today={today}
            canWrite={canWrite}
            dueSoon={now.map((need) => need.id)}
          />
        </Fold>
        <Fold title={t`The house`} answer={repairs && things ? houseAnswer(repairs, things, today) : null}>
          <PropertyRepairs property={property} today={today} canWrite={canWrite} />
          <HouseBook property={property} canWrite={canWrite} />
          <Details property={property} canWrite={canWrite} today={today} />
        </Fold>
        {isInCounty && (
          <Fold title={t`Property tax`} answer={standingWords(taxes, today).title}>
            <CountyValue taxes={taxes} today={today} />
          </Fold>
        )}
        <Fold title={t`Photos and papers`} answer={shown ? countOfFiles(shown) : null} takesFiles={canWrite}>
          <Files property={property} files={shown} error={filesError} canWrite={canWrite} />
        </Fold>
        {isForRent && (
          <Fold title={t`For rent`} answer={listings[0] ? statusWords(listings[0]) : null}>
            <ForRent property={property} canWrite={canWrite} />
          </Fold>
        )}
      </Folds>
      {canWrite && listings && !isForRent && !isLand && (
        <p className="fold-also">
          {tx`Getting empty? ${<Link to={`/listings?for=${id}`}>{t`Write a listing`}</Link>}.`}
        </p>
      )}
    </>
  );
}

interface ToDoProps {
  id?: string;
  title: string;
  className?: string;
  needs: HomeProperty['needs'];
  property: PropertyWithOwners;
  today: string;
  canWrite: boolean;
}

/** Things to do right here. Stays after the last one is done, so that it can still be taken back. */
function ToDo({ id, title, className, needs, property, today, canWrite }: ToDoProps) {
  const [done, setDone] = useState<Finished | null>(null);
  const undo = useAction(async (last: Finished) => {
    await last.undo?.();
    setDone(null);
  });
  if (needs.length === 0 && !done) return null;
  return (
    <Section title={title} className={className} {...(id && { id })}>
      <ul className="rows">
        {needs.map((need) => {
          const { what, amount, when } = needWords(need, today);
          return (
            <li key={need.id} className="row">
              <LitWindow />
              <span className="grow">
                <span className="name">{what}</span>
                <span className="soft">{when}</span>
              </span>
              {amount && <span className="number">{amount}</span>}
              {canWrite && (
                <span className="row-actions">
                  <NeedAction
                    need={need}
                    clusterId={property.clusterId}
                    propertyId={property.id}
                    today={today}
                    onFinish={setDone}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {done && (
        <p className="after" role="status">
          {done.words}.{' '}
          {done.undo && (
            <button
              type="button"
              className="text-button"
              disabled={undo.isBusy}
              onClick={() => undo.run(done)}
            >{t`Undo`}</button>
          )}
        </p>
      )}
      <Problem error={undo.error} />
    </Section>
  );
}

function Year({ property }: { property: PropertyWithOwners }) {
  const [params] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  const { data, error } = useRead('summarize_expenses', { clusterId: property.clusterId, year });
  const summary = data?.properties.find(({ propertyId }) => propertyId === property.id);
  return (
    <Section title={t`The year`} action={<YearSteps year={year} />}>
      <Problem error={error} />
      {summary && <WaySwitch />}
      {summary && <YearLines summary={summary} year={year} property={property} />}
      {data && !summary && <p className="nothing">{tx`Nothing spent in ${year}.`}</p>}
      <Kept property={property} year={year} />
    </Section>
  );
}

/** What was left of the rent, with a way to see how it adds up. */
function Kept({ property, year }: { property: PropertyWithOwners; year: number }) {
  const { clusterId, id } = property;
  const { data } = useRead('get_earnings', { clusterId, year, today: localDate(new Date()) });
  const one = data?.properties.find(({ propertyId }) => propertyId === id);
  if (!one || toCents(one.rent) === 0) return null;
  const how = <Link to={`/earnings?cluster=${clusterId}&year=${year}#${id}`}>{t`See how`}</Link>;
  const amount = wholeAmount(fromCents(Math.abs(Math.round(toCents(one.perMonth) / 100) * 100)));
  return (
    <p className="after">
      {toCents(one.perMonth) < 0
        ? tx`After everything, it was ${amount} a month short. ${how}`
        : tx`It kept ${amount} a month, after everything. ${how}`}
    </p>
  );
}

interface YearLinesProps {
  summary: PropertySummary;
  year: number;
  property: PropertyWithOwners;
}

function YearLines({ summary, year, property }: YearLinesProps) {
  const { isYours, add } = useWay();
  const { rows, totals } = add([summary]);
  const amountOf = ({ amounts: [amount], filter }: SpendingRow) => (
    <td className="number">
      <Link to={expensesPath({ cluster: property.clusterId, year, property: property.id, ...filter })}>
        {dollars(amount ?? '0.00')}
      </Link>
    </td>
  );
  return (
    <table className="sheet year">
      <thead className="unseen">
        <tr>
          <th scope="col">{isYours ? t`What for` : t`Schedule E line`}</th>
          <th scope="col">{t`Spent`}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <SpendingHead row={row} isYours={isYours} />
            {amountOf(row)}
          </tr>
        ))}
      </tbody>
      <tfoot>
        {totals.map((row, i) => (
          <tr key={row.key} className={i === 0 ? 'sum' : ''}>
            <th scope="row">{row.label}</th>
            {amountOf(row)}
          </tr>
        ))}
      </tfoot>
    </table>
  );
}

interface PartProps {
  property: PropertyWithOwners;
  canWrite: boolean;
}

function roomsOf({ bedrooms, bathrooms }: Pick<Unit, 'bedrooms' | 'bathrooms'>): string {
  return [
    bedrooms !== null && plural(bedrooms, 'bedroom'),
    bathrooms !== null && plural(bathrooms, 'bathroom'),
  ]
    .filter((words) => words !== false)
    .join(t`, `);
}

function Details({ property, canWrite, today }: PartProps & { today: string }) {
  const { squareFeet, yearBuilt, purchasedOn, purchasePrice, county, notes, owners, units } = property;
  const { landSharePercent, inServiceOn } = property;
  const bought = [
    purchasedOn && dayName(purchasedOn, today),
    purchasePrice && t`for ${dollars(purchasePrice)}`,
  ]
    .filter(Boolean)
    .join(' ');
  const facts: [string, string][] = [
    [t`What it is`, placeType(property)],
    [
      t`Units`,
      units
        .map(({ name, ...unit }) => [unitWords(name), roomsOf(unit)].filter(Boolean).join(': '))
        .join('; '),
    ],
    [
      t`Owned by`,
      listOf(owners.map(({ name, percent }) => (percent === 100 ? name : `${name} ${percent}%`))),
    ],
    [t`Rooms`, roomsOf(property)],
    [t`Size`, squareFeet === null ? '' : t`${squareFeet.toLocaleString('en-US')} square feet`],
    [t`Built`, yearBuilt === null ? '' : String(yearBuilt)],
    [t`Bought`, bought],
    [t`Land`, landSharePercent === null ? '' : t`${landSharePercent}% of the price`],
    [t`Ready to rent`, inServiceOn === null ? '' : dayName(inServiceOn, today)],
    [t`County`, county ?? ''],
    [t`Notes`, notes ?? ''],
  ];
  const known = facts.filter(([, value]) => value !== '');
  return (
    <Section
      title={t`Details`}
      action={
        canWrite && <Link className="text-button" to={`/properties/${property.id}/edit`}>{t`Edit`}</Link>
      }
    >
      {known.length === 0 ? (
        <p className="nothing">{t`Owners, rooms, and what you paid can go here.`}</p>
      ) : (
        <dl className="facts">
          {known.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </Section>
  );
}

function CountyValue({ taxes, today }: { taxes: PropertyTaxes; today: string }) {
  return (
    <Section
      title={t`Property tax`}
      action={<Link className="text-button" to={`/taxes/${taxes.propertyId}`}>{t`See the case`}</Link>}
    >
      <p>{standingWords(taxes, today).text}</p>
    </Section>
  );
}

function Latest({ property, today, canWrite }: PartProps & { today: string }) {
  const { id, clusterId } = property;
  const { data, error } = useRead('list_expenses', { clusterId, propertyId: id, limit: LATEST });
  const properties = usePropertyNames(clusterId) ?? [];
  const here = `/expenses?${new URLSearchParams({ cluster: clusterId, property: id })}`;
  return (
    <Section
      title={t`Latest expenses`}
      action={canWrite && <Link className="text-button" to={`${here}&add`}>{t`Add an expense`}</Link>}
    >
      <Problem error={error} />
      {data?.count === 0 && <p className="nothing">{t`None yet.`}</p>}
      {data && data.count > 0 && (
        <div className="one-property">
          <ExpenseTable
            expenses={data.expenses}
            properties={properties}
            past={data.expenses}
            today={today}
            canWrite={canWrite}
          />
        </div>
      )}
      {data && data.count > LATEST && (
        <p className="after-table">
          <Link to={expensesPath({ cluster: clusterId, year: 'all', property: id })}>
            {tx`See all ${data.count}`}
          </Link>
        </p>
      )}
    </Section>
  );
}

/** Without the receipts, because those are with their expenses. As many as one request can have. */
const PHOTOS_AND_PAPERS = { notReceipts: true, limit: 500 };

interface FilesProps extends PartProps {
  files: ListedFile[] | undefined;
  error: ApiError | undefined;
}

/** Photos of repairs and labels are with those. */
function ownFiles(files: ListedFile[], things: Equipment[]): ListedFile[] {
  const labels = new Set(things.map(({ photoId }) => photoId));
  return files.filter(({ id, repairId }) => repairId === null && !labels.has(id));
}

function Files({ property, files, error, canWrite }: FilesProps) {
  const { id: propertyId, clusterId } = property;
  return (
    <FileSection
      title={t`Photos and papers`}
      clusterId={clusterId}
      files={files}
      error={error}
      canWrite={canWrite}
      addWords={t`Add files`}
      about={(file) => ({ clusterId, propertyId, kind: kindOf(file) })}
    >{t`Leases, inspections, and photos can go here.`}</FileSection>
  );
}
