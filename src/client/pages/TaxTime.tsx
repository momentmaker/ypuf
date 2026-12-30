import { useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import type { BuildingFact } from '../../shared/depreciation.ts';
import { dayName, listOf, localDate, wholeAmount } from '../../shared/format.ts';
import { IRS_PAGES } from '../../shared/irs.ts';
import { dollars } from '../../shared/money.ts';
import type { Cluster } from '../../shared/records.ts';
import {
  type CostForPreparer,
  receiptPercent,
  sumOfAmounts,
  type TaxColumn,
  type TaxWorksheet,
  yearToWorkOn,
} from '../../shared/tax-time.ts';
import type { YearEndCheck } from '../../shared/year-end.ts';
import { useRole } from '../account.tsx';
import { op } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { SHARED } from '../draft.ts';
import { taxHeading } from '../headings.ts';
import { expensesPath } from '../links.ts';
import { TaxBox } from '../street/TaxBox.tsx';
import { FINE_WORDS, papersIn, QUESTION_THINGS } from '../tax-box.ts';
import { ClusterSelect, useChosenCluster } from '../ui/ClusterSelect.tsx';
import { type Drawer, Drawers } from '../ui/Drawers.tsx';
import { DrawnRow, DrawnRows } from '../ui/DrawnRow.tsx';
import { Problem } from '../ui/Field.tsx';
import { NotLoaded } from '../ui/NotLoaded.tsx';
import { Section } from '../ui/Section.tsx';
import { Page } from '../ui/Shell.tsx';
import { IrsLink, Remedy, ShowMe, TaxQuestions } from '../ui/TaxQuestion.tsx';
import { Thing } from '../ui/Thing.tsx';
import { Worksheet } from '../ui/Worksheet.tsx';
import { YearSteps } from '../ui/YearSteps.tsx';
import '../street/open-house.css';
import './tax-time.css';
import { isEnglish, known, plural, say, t } from '../../shared/translate.ts';
import { tx } from '../rich.tsx';

const TITLE = t`Tax time`;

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
        <p>{t`Nothing is shared with you yet.`}</p>
      </Page>
    );
  }
  return <TaxTime key={cluster.id} cluster={cluster} year={Number(year)} />;
}

function TaxTime({ cluster, year }: { cluster: Cluster; year: number }) {
  const { id: clusterId, name } = cluster;
  const { canWrite } = useRole(clusterId);
  const { data: sheet, error } = useRead('get_tax_worksheet', { clusterId, year });
  const questions = useRead('check_tax_year', { clusterId, year });
  const checks = questions.data;
  const today = localDate(new Date());
  const hasRentals = sheet !== undefined && sheet.columns.length > 0;
  const left = checks?.filter(({ isAnswered }) => !isAnswered).length ?? 0;
  const isLoaded = (sheet ?? error) !== undefined && (checks ?? questions.error) !== undefined;
  // The card has it once there's nothing left to answer.
  const isPackInCard = hasRentals && checks !== undefined && (left === 0 || !canWrite);
  const wornOut = sumOfAmounts(sheet?.columns.map(({ depreciation }) => depreciation.total) ?? []);
  const drawers: (Drawer | false)[] = !hasRentals
    ? []
    : [
        {
          thing: 'calculator',
          label: t`The numbers`,
          note: t`Schedule E`,
          inside: (
            <>
              <Sheets sheet={sheet} clusterId={clusterId} canWrite={canWrite} title={name} />
              <Notes sheet={sheet} clusterId={clusterId} />
            </>
          ),
        },
        {
          thing: 'house',
          label: t`Depreciation`,
          note: wornOut === null ? '' : wholeAmount(wornOut),
          inside: <DepreciationDetails columns={sheet.columns} year={year} canWrite={canWrite} />,
        },
        checks !== undefined &&
          checks.length > 0 && {
            thing: 'checklist',
            label: t`All questions`,
            note: t`${checks.length - left} of ${checks.length} answered`,
            inside: <Checks checks={checks} clusterId={clusterId} year={year} canWrite={canWrite} />,
          },
      ];
  return (
    <Page
      title={TITLE}
      heading={hasRentals && checks ? taxHeading(left, year, today) : undefined}
      {...(hasRentals && {
        stage: <div className="look-in">{checks && <TaxBox year={year} {...papersIn(checks)} />}</div>,
        beside: checks && (
          <TaxQuestions key={year} clusterId={clusterId} year={year} checks={checks} canWrite={canWrite} />
        ),
      })}
    >
      <div className="toolbar no-print">
        <YearSteps year={year} path={(to) => `/tax-time/${to}`} />
        <ClusterSelect value={clusterId} />
        <span className="last sheet-actions">
          {isLoaded && !isPackInCard && (
            <a
              className="text-button"
              href={`/api/tax-pack/${clusterId}/${year}`}
              download
            >{t`Get the tax pack now`}</a>
          )}
          <button type="button" className="button quiet" onClick={() => window.print()}>{t`Print it`}</button>
        </span>
      </div>
      {!isEnglish() && (
        <p className="no-print">{t`This page prints in Chinese. For your tax preparer, get the tax pack. It’s in English.`}</p>
      )}
      <NotLoaded reads={[{ error }, questions]} />
      {sheet?.columns.length === 0 && <p className="nothing">{tx`No rentals in ${year}.`}</p>}
      <Drawers drawers={drawers.filter((one) => one !== false)} />
      {hasRentals && (
        <p className="soft after no-print">{t`A worksheet, not tax advice. ypuf doesn’t file anything.`}</p>
      )}
    </Page>
  );
}

interface ChecksProps {
  checks: YearEndCheck[];
  clusterId: string;
  year: number;
  canWrite: boolean;
}

/** Every question, for whoever wants to change an answer or see what ypuf looked at. */
function Checks({ checks, clusterId, year, canWrite }: ChecksProps) {
  const again = useAction((questionId: string) =>
    op('answer_tax_question', { clusterId, year, questionId, isFine: false }),
  );
  return (
    <div className="no-print">
      <DrawnRows>
        {checks.map((check) => (
          <DrawnRow
            key={check.id}
            picture={<Thing name={QUESTION_THINGS[check.kind]} />}
            name={say(check.title)}
            about={check.isAnswered ? t`${FINE_WORDS[check.kind]}.` : say(check.words)}
            side={
              check.isAnswered ? (
                canWrite && (
                  <button
                    type="button"
                    className="text-button"
                    disabled={again.isBusy}
                    onClick={() => again.run(check.id)}
                  >{t`Ask me again`}</button>
                )
              ) : (
                <>
                  {canWrite ? (
                    <Remedy clusterId={clusterId} year={year} check={check} />
                  ) : (
                    <ShowMe clusterId={clusterId} year={year} check={check} />
                  )}
                  {check.page && <IrsLink page={check.page} />}
                </>
              )
            }
          />
        ))}
      </DrawnRows>
      <Problem error={again.error} />
    </div>
  );
}

interface SheetsProps {
  sheet: TaxWorksheet;
  clusterId: string;
  canWrite: boolean;
  title: string;
}

const noRentWords = (year: number) => t`No rent is recorded for ${year} yet, so lines 3 and 21 are blank.`;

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
        title={t`Schedule E for ${year}`}
        action={
          percent !== null && (
            <p>
              {tx`${percent}% of what you spent has a receipt. ${
                without > 0 && (
                  <Link
                    className="text-button"
                    to={expensesPath({ cluster: clusterId, year, receipt: 'missing' })}
                  >{tx`See the ${without} without one`}</Link>
                )
              }`}
            </p>
          )
        }
      >
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table has to scroll by keyboard too */}
        <section className="scroller" tabIndex={0} aria-label={t`Schedule E for ${year}`}>
          <Worksheet {...shared} columns={columns} canWrite={canWrite} totalOf={columns} isWide />
        </section>
        {one && (
          <div className="one-sheet">
            {columns.length > 1 && (
              <select
                aria-label={t`Property`}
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
        <h1>{tx`Schedule E worksheet, ${year}`}</h1>
        <p>
          {tx`${title}. From ypuf, ${dayName(localDate(new Date()), '')}. A worksheet, not tax advice. Nothing was filed.`}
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
  price: t`what you paid`,
  land_share: t`how much of the price was land`,
  date: t`the day it was first ready to rent`,
};

const PREPARER_WORDS: Record<CostForPreparer['why'], string> = {
  five_year: t`Appliances, carpet, and furniture go over 5 years, often with a big first-year deduction. Your tax preparer works that out.`,
  fifteen_year: t`Fences, driveways, and shrubs go over 15 years, often with a big first-year deduction. Your tax preparer works that out.`,
  old_rules: t`It’s been in use since before 1987, under older rules. Your tax preparer has them.`,
  unknown_kind: t`How many years it takes depends on what kind of place this is. Ask your tax preparer.`,
};

interface DepreciationDetailsProps {
  columns: TaxColumn[];
  year: number;
  canWrite: boolean;
}

function DepreciationDetails({ columns, year, canWrite }: DepreciationDetailsProps) {
  return (
    <Section className="tax-part" id="depreciation" title={t`Where line 18 comes from`}>
      <p>
        {tx`A building wears out on paper, a little every year: over 27.5 years for homes, and 39 for commercial places and short stays. ypuf uses the IRS’s own tables, from ${IRS_PAGES.depreciation.title}. ${<a className="no-print" href={IRS_PAGES.depreciation.url} target="_blank" rel="noreferrer">{t`What the IRS says`}</a>}`}
      </p>
      {columns.map((column) => (
        <DepreciationOf key={column.propertyId} column={column} year={year} canWrite={canWrite} />
      ))}
      <p className="soft after">{t`Did you live there before you rented it out, or sell it during the year? Tell your tax preparer, because both change these numbers.`}</p>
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
              <th scope="col">{t`What`}</th>
              <th scope="col" className="number">{t`Cost`}</th>
              <th scope="col" className="ready">{t`In use since`}</th>
              <th scope="col" className="number rate">
                {tx`Rate for ${year}`}
              </th>
              <th scope="col" className="number">{t`This year`}</th>
            </tr>
          </thead>
          <tbody>
            {items.map(({ expenseId, label, cost, inServiceOn, years, percent, amount }) => (
              <tr key={expenseId ?? 'building'}>
                <th scope="row">
                  {known(label)}
                  <span className="on-line">{tx`over ${years} years`}</span>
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
          {tx`For the building, ypuf still needs ${listOf(missing.map((fact) => FACT_WORDS[fact]))}. ${canWrite && <Link className="text-button no-print" to={`/properties/${propertyId}/edit`}>{t`Fill it in`}</Link>}`}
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
        ? [{ key: `filing ${propertyId}`, name, words: say(filing.words), page: filing.page }]
        : []),
      ...(personalUse
        ? [{ key: `days ${propertyId}`, name, words: say(personalUse), page: IRS_PAGES.rentals }]
        : []),
    ]),
  ];
  return (
    <Section className="tax-part" title={t`Before you copy it over`}>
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
                {tx`${plural(shared.count, 'expense')} shared by all, ${dollars(shared.total)}`}
              </span>
              <span className="soft">{t`Not in any column above, because the form wants each cost under a property.`}</span>
            </span>
            <Link
              className="text-button no-print"
              to={expensesPath({ cluster: clusterId, year, property: SHARED })}
            >{t`See them`}</Link>
          </li>
        )}
      </ul>
      <p className="soft after">
        {year === formYear
          ? t`Line numbers are from the ${formYear} form.`
          : t`Line numbers are from the ${formYear} form, and the one for ${year} may differ.`}
      </p>
    </Section>
  );
}
