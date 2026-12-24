import { useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import type { BuildingFact } from '../../shared/depreciation.ts';
import { dayName, listOf, localDate, plural } from '../../shared/format.ts';
import { IRS_PAGES, type IrsPage } from '../../shared/irs.ts';
import { dollars } from '../../shared/money.ts';
import type { Cluster } from '../../shared/records.ts';
import {
  type CostForPreparer,
  receiptPercent,
  type TaxColumn,
  type TaxWorksheet,
  yearToWorkOn,
} from '../../shared/tax-time.ts';
import type { YearEndCheck } from '../../shared/year-end.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useRead } from '../data.ts';
import { SHARED } from '../draft.ts';
import { expensesPath } from '../links.ts';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { Problem } from '../ui/Field.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { WorkAdvice } from '../ui/WorkAdvice.tsx';
import { Worksheet } from '../ui/Worksheet.tsx';
import { YearSteps } from '../ui/YearSteps.tsx';
import './tax-time.css';

const TITLE = 'Tax time';

export function TaxTimePage() {
  const { year = '' } = useParams();
  const [params] = useSearchParams();
  const cluster = useChosenCluster();
  if (!/^\d{4}$/.test(year)) {
    const usual = yearToWorkOn(localDate(new Date()));
    return <Navigate to={{ pathname: `/tax-time/${usual}`, search: params.toString() }} replace />;
  }
  if (!cluster) {
    return (
      <Page title={TITLE}>
        <p>Nothing is shared with you yet.</p>
      </Page>
    );
  }
  return <TaxTime key={cluster.id} cluster={cluster} year={Number(year)} />;
}

function TaxTime({ cluster, year }: { cluster: Cluster; year: number }) {
  const { id: clusterId, name } = cluster;
  const { canWrite } = useRole(clusterId);
  const { data: sheet, error, reload } = useRead('get_tax_worksheet', { clusterId, year });
  const { data: checks } = useRead('check_tax_year', { clusterId, year });
  return (
    <Page title={TITLE}>
      <div className="toolbar no-print">
        <YearSteps year={year} path={(to) => `/tax-time/${to}`} />
        <ClusterSelect value={clusterId} />
        <span className="last sheet-actions">
          <a className="button quiet" href={`/api/tax-time/${clusterId}/${year}`} download>
            Get the spreadsheet
          </a>
          <button type="button" className="button quiet" onClick={() => window.print()}>
            Print it
          </button>
        </span>
      </div>
      <p className="after no-print">
        Your year laid out like Schedule E, for you or your tax preparer to copy over. It’s a worksheet, not
        tax advice, and ypuf doesn’t file anything.
      </p>
      <Problem error={error} />
      {error && !sheet && (
        <button type="button" className="button quiet" onClick={reload}>
          Try again
        </button>
      )}
      {sheet?.columns.length === 0 && <p className="nothing">No rentals in {year}.</p>}
      {sheet && sheet.columns.length > 0 && (
        <>
          <Checks checks={checks ?? []} clusterId={clusterId} year={year} canWrite={canWrite} />
          <Sheets sheet={sheet} clusterId={clusterId} canWrite={canWrite} title={name} />
          <DepreciationDetails columns={sheet.columns} year={year} canWrite={canWrite} />
          <Notes sheet={sheet} clusterId={clusterId} />
        </>
      )}
    </Page>
  );
}

const CHECKS_AT_FIRST = 6;

interface ChecksProps {
  checks: YearEndCheck[];
  clusterId: string;
  year: number;
  canWrite: boolean;
}

function Checks({ checks, clusterId, year, canWrite }: ChecksProps) {
  const [isOpen, setOpen] = useState(false);
  if (checks.length === 0) return null;
  const shown = isOpen ? checks : checks.slice(0, CHECKS_AT_FIRST);
  return (
    <Section className="tax-part no-print" title="Worth a look before you file">
      <ul className="rows checks">
        {shown.map((check) => (
          <li key={`${check.kind} ${check.title}`} className="row">
            <span className="grow">
              <span className="name">{check.title}</span>
              <span className="soft">{check.words}</span>
            </span>
            <span className="row-actions">
              <CheckActions check={check} clusterId={clusterId} year={year} canWrite={canWrite} />
              {check.page && <IrsLink page={check.page} />}
            </span>
          </li>
        ))}
      </ul>
      {shown.length < checks.length && (
        <button type="button" className="text-button" onClick={() => setOpen(true)}>
          Show all {checks.length}
        </button>
      )}
    </Section>
  );
}

function CheckActions({
  check,
  clusterId,
  year,
  canWrite,
}: Omit<ChecksProps, 'checks'> & { check: YearEndCheck }) {
  const { kind, propertyId, expense, look } = check;
  const lookPath = expensesPath({
    cluster: clusterId,
    year,
    property: kind === 'no_property' ? SHARED : propertyId,
    ...look,
  });
  if (kind === 'depreciation' && canWrite) {
    return (
      <Link className="text-button" to={`/properties/${propertyId}/edit`}>
        Fill it in
      </Link>
    );
  }
  return (
    <>
      {expense && canWrite && (
        <WorkAdvice
          cost={{ clusterId, propertyId, isRecorded: true, ...expense }}
          onChoose={(choice) => op('update_expense', { expenseId: expense.id, ...choice })}
        />
      )}
      {(look || kind === 'no_property') && (
        <Link className="text-button" to={lookPath}>
          Show me
        </Link>
      )}
    </>
  );
}

function IrsLink({ page }: { page: IrsPage }) {
  return (
    <a className="text-button quiet" href={page.url} target="_blank" rel="noreferrer" title={page.title}>
      What the IRS says
    </a>
  );
}

interface SheetsProps {
  sheet: TaxWorksheet;
  clusterId: string;
  canWrite: boolean;
  title: string;
}

const noRentWords = (year: number) => `No rent is recorded for ${year} yet, so lines 3 and 21 are blank.`;

/** The real form has room for this many properties on a page. */
const COLUMNS_ON_PAPER = 3;

function Sheets({ sheet, clusterId, canWrite, title }: SheetsProps) {
  const { columns, year } = sheet;
  const [chosen, setChosen] = useState(columns[0]?.propertyId);
  const one = columns.find(({ propertyId }) => propertyId === chosen) ?? columns[0];
  const { without } = sheet.receipts;
  const percent = receiptPercent(sheet.receipts);
  const pages = Array.from({ length: Math.ceil(columns.length / COLUMNS_ON_PAPER) }, (_, i) =>
    columns.slice(i * COLUMNS_ON_PAPER, (i + 1) * COLUMNS_ON_PAPER),
  );
  const shared = { clusterId, year };
  const hasNoRent = columns.every(({ rent }) => rent === null);
  return (
    <>
      <Section
        className="tax-part no-print"
        title={`Schedule E for ${year}`}
        action={
          percent !== null && (
            <p>
              {percent}% of what you spent has a receipt.{' '}
              {without > 0 && (
                <Link
                  className="text-button"
                  to={expensesPath({ cluster: clusterId, year, receipt: 'missing' })}
                >
                  See the {without} without one
                </Link>
              )}
            </p>
          )
        }
      >
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table has to scroll by keyboard too */}
        <section className="scroller" tabIndex={0} aria-label={`Schedule E for ${year}`}>
          <Worksheet {...shared} columns={columns} canWrite={canWrite} totalOf={columns} isWide />
        </section>
        {one && (
          <div className="one-sheet">
            {columns.length > 1 && (
              <select
                aria-label="Property"
                className="input"
                value={one.propertyId}
                onChange={(event) => setChosen(event.target.value)}
              >
                {columns.map(({ propertyId, name }) => (
                  <option key={propertyId} value={propertyId}>
                    {name}
                  </option>
                ))}
              </select>
            )}
            <Worksheet key={one.propertyId} {...shared} columns={[one]} canWrite={canWrite} />
          </div>
        )}
        {hasNoRent && <p className="soft after">{noRentWords(year)}</p>}
      </Section>
      <div className="paper">
        <h1>Schedule E worksheet, {year}</h1>
        <p>
          {title}. From ypuf, {dayName(localDate(new Date()), '')}. A worksheet, not tax advice. Nothing was
          filed.
        </p>
        {pages.map((page, i) => (
          <Worksheet
            key={page[0]?.propertyId}
            {...shared}
            columns={page}
            canWrite={false}
            {...(i === pages.length - 1 ? { totalOf: columns } : {})}
          />
        ))}
        {hasNoRent && <p>{noRentWords(year)}</p>}
      </div>
    </>
  );
}

const FACT_WORDS: Record<BuildingFact, string> = {
  price: 'what you paid',
  land_share: 'how much of the price was land',
  date: 'the day it was first ready to rent',
};

const PREPARER_WORDS: Record<CostForPreparer['why'], string> = {
  five_year:
    'Appliances, carpet, and furniture go over 5 years, often with a big first-year deduction. Your tax preparer works that out.',
  fifteen_year:
    'Fences, driveways, and shrubs go over 15 years, often with a big first-year deduction. Your tax preparer works that out.',
  old_rules: 'It’s been in use since before 1987, under older rules. Your tax preparer has them.',
  unknown_kind: 'How many years it takes depends on what kind of place this is. Ask your tax preparer.',
};

interface DepreciationDetailsProps {
  columns: TaxColumn[];
  year: number;
  canWrite: boolean;
}

function DepreciationDetails({ columns, year, canWrite }: DepreciationDetailsProps) {
  return (
    <Section className="tax-part" id="depreciation" title="Where line 18 comes from">
      <p>
        A building wears out on paper, a little every year: over 27.5 years for homes, and 39 for commercial
        places and short stays. ypuf uses the IRS’s own tables, from {IRS_PAGES.depreciation.title}.{' '}
        <a className="no-print" href={IRS_PAGES.depreciation.url} target="_blank" rel="noreferrer">
          What the IRS says
        </a>
      </p>
      {columns.map((column) => (
        <DepreciationOf key={column.propertyId} column={column} year={year} canWrite={canWrite} />
      ))}
      <p className="soft after">
        Did you live there before you rented it out, or sell it during the year? Tell your tax preparer,
        because both change these numbers.
      </p>
    </Section>
  );
}

function DepreciationOf({ column, year, canWrite }: { column: TaxColumn; year: number; canWrite: boolean }) {
  const { propertyId, name, depreciation } = column;
  const { items, missing, forPreparer } = depreciation;
  const isEmpty = items.length + missing.length + forPreparer.length === 0;
  if (isEmpty) return null;
  return (
    <section className="depreciation" id={`depreciation-${propertyId}`}>
      <h3>{name}</h3>
      {items.length > 0 && (
        <table className="sheet">
          <thead>
            <tr>
              <th scope="col">What</th>
              <th scope="col" className="number">
                Cost
              </th>
              <th scope="col" className="ready">
                In use since
              </th>
              <th scope="col" className="number rate">
                Rate for {year}
              </th>
              <th scope="col" className="number">
                This year
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map(({ expenseId, label, cost, inServiceOn, years, percent, amount }) => (
              <tr key={expenseId ?? 'building'}>
                <th scope="row">
                  {label}
                  <span className="on-line">over {years} years</span>
                </th>
                <td className="number">{dollars(cost)}</td>
                <td className="ready">{dayName(inServiceOn, '')}</td>
                <td className="number rate">{percent}</td>
                <td className="number">{dollars(amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {missing.length > 0 && (
        <p className="missing">
          For the building, ypuf still needs {listOf(missing.map((fact) => FACT_WORDS[fact]))}.{' '}
          {canWrite && (
            <Link className="text-button no-print" to={`/properties/${propertyId}/edit`}>
              Fill it in
            </Link>
          )}
        </p>
      )}
      {forPreparer.length > 0 && (
        <ul className="rows">
          {forPreparer.map(({ expenseId, label, cost, why }) => (
            <li key={expenseId ?? 'building'} className="row">
              <span className="grow">
                <span className="name">{label}</span>
                <span className="soft">{PREPARER_WORDS[why]}</span>
              </span>
              <span className="number">{dollars(cost)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Notes({ sheet, clusterId }: { sheet: TaxWorksheet; clusterId: string }) {
  const { columns, shared, year, formYear } = sheet;
  const notes = [
    ...columns.flatMap(({ propertyId, name, filing, personalUse }) => [
      ...(filing.words
        ? [{ key: `filing ${propertyId}`, name, words: filing.words, page: filing.page }]
        : []),
      ...(personalUse
        ? [{ key: `days ${propertyId}`, name, words: personalUse, page: IRS_PAGES.rentals }]
        : []),
    ]),
  ];
  return (
    <Section className="tax-part" title="Before you copy it over">
      <ul className="rows">
        {notes.map(({ key, name, words, page }) => (
          <li key={key} className="row">
            <span className="grow">
              <span className="name">{name}</span>
              <span className="soft">{words}</span>
            </span>
            <span className="no-print">
              <IrsLink page={page} />
            </span>
          </li>
        ))}
        {shared && (
          <li className="row">
            <span className="grow">
              <span className="name">
                {plural(shared.count, 'expense')} shared by all, {dollars(shared.total)}
              </span>
              <span className="soft">
                Not in any column above, because the form wants each cost under a property.
              </span>
            </span>
            <Link
              className="text-button no-print"
              to={expensesPath({ cluster: clusterId, year, property: SHARED })}
            >
              See them
            </Link>
          </li>
        )}
      </ul>
      <p className="soft after">
        {year === formYear
          ? `Line numbers are from the ${formYear} form.`
          : `Line numbers are from the ${formYear} form, and the one for ${year} may differ.`}
      </p>
    </Section>
  );
}
