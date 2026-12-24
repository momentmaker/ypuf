import { useEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { placeType, unitWords } from '../../shared/buildings.ts';
import { type CategoryId, DEDUCTIBLE, isDeductible } from '../../shared/categories.ts';
import type { HomeProperty } from '../../shared/home.ts';
import { dollars } from '../../shared/money.ts';
import type { PropertySummary, PropertyWithOwners, Unit } from '../../shared/records.ts';
import { useRole } from '../account.tsx';
import { upload } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { dayName, listOf, localDate, plural } from '../format.ts';
import { expensesPath } from '../links.ts';
import { houseOf, nameOf, useHomes, usePropertyNames } from '../properties.ts';
import { needWords } from '../street/words.ts';
import { standingWords } from '../tax-words.ts';
import { Bills } from '../ui/Bills.tsx';
import { ExpenseTable } from '../ui/ExpenseTable.tsx';
import { Problem } from '../ui/Field.tsx';
import { FilePicker } from '../ui/FilePicker.tsx';
import { FileThumb, fileUrl } from '../ui/FileThumb.tsx';
import { ForRent } from '../ui/ForRent.tsx';
import { LitWindow } from '../ui/Icon.tsx';
import { NeedAction } from '../ui/NeedAction.tsx';
import { PropertyRepairs } from '../ui/PropertyRepairs.tsx';
import { Renting } from '../ui/Renting.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { YearSteps } from '../ui/YearSteps.tsx';
import { Failed } from './Failed.tsx';

const LATEST = 5;

export function PropertyPage() {
  const { propertyId = '' } = useParams();
  const { data: property, error, reload } = useRead('get_property', { propertyId });
  const { homes } = useHomes();
  const needs = homes?.find(({ id }) => id === propertyId)?.needs ?? [];
  if (property) return <Property key={propertyId} property={property} needs={needs} />;
  return error ? <Failed error={error} onRetry={reload} /> : <Page title="Property">{null}</Page>;
}

function useScrollToHash(): void {
  useEffect(() => {
    const target = window.location.hash.slice(1);
    if (target) document.getElementById(target)?.scrollIntoView();
  }, []);
}

function Property({ property, needs }: { property: PropertyWithOwners; needs: HomeProperty['needs'] }) {
  const { id, clusterId, street, city, state, zip } = property;
  const today = localDate(new Date());
  const { canWrite } = useRole(clusterId);
  const looseEnds = needs.filter(({ kind }) => kind !== 'bill' && kind !== 'repair');
  useScrollToHash();
  return (
    <Page
      title={nameOf(property)}
      subtitle={`${property.nickname ? `${street}, ` : ''}${city}, ${state} ${zip}`}
      back={{ to: '/properties', label: 'Properties' }}
      house={houseOf(property)}
      isAwake={needs.length > 0}
    >
      <div className="columns">
        <div>
          <Renting property={property} today={today} canWrite={canWrite} />
          <Bills
            clusterId={clusterId}
            propertyId={id}
            today={today}
            canWrite={canWrite}
            dueSoon={needs.map((need) => need.id)}
          />
          {looseEnds.length > 0 && (
            <LooseEnds needs={looseEnds} property={property} today={today} canWrite={canWrite} />
          )}
          <PropertyRepairs property={property} today={today} canWrite={canWrite} />
        </div>
        <div>
          <Year property={property} />
          <Details property={property} canWrite={canWrite} today={today} />
          <CountyValue propertyId={id} today={today} />
        </div>
      </div>
      <Latest property={property} today={today} canWrite={canWrite} />
      <ForRent property={property} canWrite={canWrite} />
      <Files property={property} canWrite={canWrite} />
    </Page>
  );
}

interface LooseEndsProps {
  needs: HomeProperty['needs'];
  property: PropertyWithOwners;
  today: string;
  canWrite: boolean;
}

function LooseEnds({ needs, property, today, canWrite }: LooseEndsProps) {
  return (
    <Section title="Loose ends">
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
                    onFinish={() => {}}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function Year({ property }: { property: PropertyWithOwners }) {
  const [params] = useSearchParams();
  const year = Number(params.get('year')) || new Date().getFullYear();
  const { data, error } = useRead('summarize_expenses', { clusterId: property.clusterId, year });
  const summary = data?.properties.find(({ propertyId }) => propertyId === property.id);
  return (
    <Section title="The year" action={<YearSteps year={year} />}>
      <Problem error={error} />
      {summary && <YearLines summary={summary} year={year} property={property} />}
      {data && !summary && <p className="nothing">Nothing spent in {year}.</p>}
    </Section>
  );
}

interface YearLinesProps {
  summary: PropertySummary;
  year: number;
  property: PropertyWithOwners;
}

function YearLines({ summary, year, property }: YearLinesProps) {
  const linkTo = (category: CategoryId | typeof DEDUCTIBLE) =>
    expensesPath({ cluster: property.clusterId, year, property: property.id, category });
  const deductible = summary.lines.filter(({ category }) => isDeductible(category));
  return (
    <table className="sheet year">
      <thead className="unseen">
        <tr>
          <th scope="col">Schedule E line</th>
          <th scope="col">Spent</th>
        </tr>
      </thead>
      <tbody>
        {deductible.map(({ category, label, scheduleELine, total }) => (
          <tr key={category}>
            <th scope="row">
              <span className="line">{scheduleELine}</span>
              {label}
            </th>
            <td className="number">
              <Link to={linkTo(category)}>{dollars(total)}</Link>
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="sum">
          <th scope="row">To deduct</th>
          <td className="number">
            <Link to={linkTo(DEDUCTIBLE)}>{dollars(summary.deductibleTotal)}</Link>
          </td>
        </tr>
        {summary.lines.length > deductible.length && (
          <tr>
            <th scope="row">Improvements, depreciated over years</th>
            <td className="number">
              <Link to={linkTo('improvement')}>{dollars(summary.improvementTotal)}</Link>
            </td>
          </tr>
        )}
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
    .join(', ');
}

function Details({ property, canWrite, today }: PartProps & { today: string }) {
  const { squareFeet, yearBuilt, purchasedOn, purchasePrice, county, notes, owners, units } = property;
  const bought = [
    purchasedOn && dayName(purchasedOn, today),
    purchasePrice && `for ${dollars(purchasePrice)}`,
  ]
    .filter(Boolean)
    .join(' ');
  const facts: [string, string][] = [
    ['What it is', placeType(property)],
    [
      'Units',
      units
        .map(({ name, ...unit }) => [unitWords(name), roomsOf(unit)].filter(Boolean).join(': '))
        .join('; '),
    ],
    ['Owned by', listOf(owners.map(({ name, percent }) => (percent === 100 ? name : `${name} ${percent}%`)))],
    ['Rooms', roomsOf(property)],
    ['Size', squareFeet === null ? '' : `${squareFeet.toLocaleString('en-US')} square feet`],
    ['Built', yearBuilt === null ? '' : String(yearBuilt)],
    ['Bought', bought],
    ['County', county ?? ''],
    ['Notes', notes ?? ''],
  ];
  const known = facts.filter(([, value]) => value !== '');
  return (
    <Section
      title="Details"
      action={
        canWrite && (
          <Link className="text-button" to={`/properties/${property.id}/edit`}>
            Edit
          </Link>
        )
      }
    >
      {known.length === 0 ? (
        <p className="nothing">Owners, rooms, and what you paid can go here.</p>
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

function CountyValue({ propertyId, today }: { propertyId: string; today: string }) {
  const { data: taxes } = useRead('get_tax_case', { propertyId, today });
  if (!taxes || taxes.match === 'no_data' || taxes.match === 'not_covered') return null;
  const { title, text } = standingWords(taxes, today);
  return (
    <Section
      title="Property tax"
      action={
        <Link className="text-button" to={`/taxes/${propertyId}`}>
          See the case
        </Link>
      }
    >
      <p>
        <strong>{title}.</strong> {text}
      </p>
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
      title="Latest expenses"
      action={
        canWrite && (
          <Link className="text-button" to={`${here}&add`}>
            Add an expense
          </Link>
        )
      }
    >
      <Problem error={error} />
      {data?.count === 0 && <p className="nothing">None yet.</p>}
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
            See all {data.count}
          </Link>
        </p>
      )}
    </Section>
  );
}

function Files({ property, canWrite }: PartProps) {
  const { id: propertyId, clusterId } = property;
  const { data, error } = useRead('list_files', { clusterId, propertyId });
  const add = useAction((files: File[]) =>
    Promise.all(
      files.map((file) =>
        upload(file, {
          clusterId,
          propertyId,
          kind: file.type === 'application/pdf' ? 'document' : 'photo',
        }),
      ),
    ),
  );
  const files = data?.filter(({ kind, repairId }) => kind !== 'receipt' && repairId === null);
  return (
    <Section
      title="Photos and papers"
      action={
        canWrite && (
          <FilePicker className="text-button" isBusy={add.isBusy} isMultiple onPick={add.run}>
            Add files
          </FilePicker>
        )
      }
    >
      <Problem error={add.error ?? error} />
      {files?.length === 0 && <p className="nothing">Leases, inspections, and photos can go here.</p>}
      <ul className="gallery">
        {files?.map((file) => (
          <li key={file.id}>
            <a href={fileUrl(file.id)} target="_blank" rel="noreferrer">
              <FileThumb file={file} />
              <span>{file.name}</span>
            </a>
          </li>
        ))}
      </ul>
    </Section>
  );
}
