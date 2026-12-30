import type { BillChange, BillsAhead } from '../../shared/bill-changes.ts';
import { listOf, wholeAmount } from '../../shared/format.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import { known, t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import type { PropertyChoice } from './ExpenseInputs.tsx';
import { Section } from './Section.tsx';

const placeIn = (properties: PropertyChoice[], propertyId: string | null): string =>
  properties.find(({ id }) => id === propertyId)?.name ?? t`Every property`;

/** Without a sign or cents, because nobody plans a year to the cent. */
const about = (amount: string) => wholeAmount(fromCents(Math.round(Math.abs(toCents(amount)) / 100) * 100));
const isLess = (amount: string) => toCents(amount) < 0;

const perYearWords = (amount: string): string =>
  isLess(amount) ? t`${about(amount)} less a year` : t`${about(amount)} more a year`;

export const isAllCheaper = (changes: BillChange[]): boolean =>
  changes.every(({ perYear }) => isLess(perYear));

interface WhatWentUpProps {
  clusterId: string;
  propertyId?: string;
  /** Names the property on each row. Leave out on that property's own page. */
  properties?: PropertyChoice[];
}

/** Repeating bills that cost something else than before. Shows nothing when none do. */
export function WhatWentUp({ clusterId, propertyId, properties }: WhatWentUpProps) {
  const { data } = useRead('compare_bills', { clusterId, ...(propertyId && { propertyId }) });
  if (!data || data.changes.length === 0) return null;
  return <Changes changes={data.changes} properties={properties} />;
}

function Changes({
  changes,
  properties,
}: {
  changes: BillChange[];
  properties: PropertyChoice[] | undefined;
}) {
  const total = changes.reduce((cents, { perYear }) => cents + toCents(perYear), 0);
  const perYear = fromCents(total);
  const perMonth = about(fromCents(Math.round(total / 12)));
  const totalWords = isLess(perYear)
    ? tx`All together, that’s ${about(perYear)} less a year, or ${perMonth} a month.`
    : tx`All together, that’s ${about(perYear)} more a year, or ${perMonth} a month.`;
  return (
    <Section title={isAllCheaper(changes) ? t`What got cheaper` : t`What went up`}>
      <ul className="rows">
        {changes.map(({ billId, title, before, now, propertyId, perYear: difference }) => (
          <li key={billId} className="row">
            <span className="grow">
              <span className="name">{known(title)}</span>
              {properties && <span className="soft">{placeIn(properties, propertyId)}</span>}
              <span className="soft">{tx`${dollars(before)} before, ${dollars(now)} now`}</span>
            </span>
            <span className="number">{perYearWords(difference)}</span>
          </li>
        ))}
      </ul>
      {total !== 0 && (
        <p className="after">{changes.length === 1 ? tx`That’s ${perMonth} a month.` : totalWords}</p>
      )}
    </Section>
  );
}

/** What every bill on the list adds up to. */
export function NextTwelveMonths({
  clusterId,
  properties,
}: {
  clusterId: string;
  properties: PropertyChoice[];
}) {
  const { data } = useRead('compare_bills', { clusterId });
  if (!data || data.ahead.properties.length === 0) return null;
  const { total, properties: rows, unknown }: BillsAhead = data.ahead;
  return (
    <Section title={t`The next 12 months`}>
      <p>{tx`About ${about(total)}, with every bill here as often as it comes.`}</p>
      <ul className="rows after">
        {rows.map((row) => (
          <li key={row.propertyId} className="row">
            <span className="grow name">{placeIn(properties, row.propertyId)}</span>
            <span className="number">{about(row.total)}</span>
          </li>
        ))}
      </ul>
      {unknown.length > 0 && (
        <p className="soft after">
          {t`Not counted, because the amount isn’t in yet: ${listOf(unknown.map(({ title }) => known(title)))}.`}
        </p>
      )}
    </Section>
  );
}
