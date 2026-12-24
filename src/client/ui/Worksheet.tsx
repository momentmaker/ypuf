import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { dollars } from '../../shared/money.ts';
import {
  FORM_LINES,
  type FormLine,
  receiptPercent,
  sumOfAmounts,
  type TaxColumn,
} from '../../shared/tax-time.ts';
import { say, t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { expensesPath, NO_NAME } from '../links.ts';
import { tx } from '../rich.tsx';
import { Problem } from './Field.tsx';

interface WorksheetProps {
  columns: TaxColumn[];
  clusterId: string;
  year: number;
  canWrite: boolean;
  /** Adds a last column for all of these together, when there are several. */
  totalOf?: TaxColumn[];
  /** Keeps the lines in view while the properties scroll by. */
  isWide?: boolean;
}

/** The property's id, or null for all of them. */
type PathOf = (property: string | null) => string;

interface AmountLine extends Pick<FormLine, 'amountOf'> {
  key: string;
  line?: string;
  label: string;
  pathOf?: PathOf | undefined;
  className?: string;
}

const nullIfNone = (amount: string) => (amount === '0.00' ? null : amount);

/** What line 19 is made of. The form asks for a list. */
function namesOnLine19(columns: TaxColumn[]): { nameId: string | null; label: string }[] {
  const names = new Map(columns.flatMap(({ others }) => others.map((other) => [other.nameId, other.label])));
  if (![...names.keys()].some((nameId) => nameId !== null)) return [];
  return [...names].map(([nameId, label]) => ({
    nameId,
    label: nameId === null ? t`Without a name` : label,
  }));
}

/** Part I of Schedule E, with a column for each property. Every amount opens to what is behind it. */
export function Worksheet(props: WorksheetProps) {
  const { columns, clusterId, year, canWrite, totalOf = [], isWide = false } = props;
  const hasTotal = totalOf.length > 1;
  const openTo =
    (filter: Pick<Parameters<typeof expensesPath>[0], 'category' | 'name' | 'receipt'>): PathOf =>
    (property) =>
      expensesPath({ cluster: clusterId, year, property, ...filter });

  const amountRow = ({ key, line = '', label, amountOf, pathOf, className = '' }: AmountLine) => (
    <tr key={key} className={className}>
      <Head line={line} label={label} />
      {columns.map((column) => (
        <Amount key={column.propertyId} amount={amountOf(column)} to={pathOf?.(column.propertyId)} />
      ))}
      {hasTotal && <Amount amount={sumOfAmounts(totalOf.map(amountOf))} to={pathOf?.(null)} />}
    </tr>
  );
  const factRow = (line: string, label: string, factOf: (column: TaxColumn) => ReactNode) => (
    <tr>
      <Head line={line} label={label} />
      {columns.map((column) => (
        <td key={column.propertyId} className="number">
          {factOf(column)}
        </td>
      ))}
      {hasTotal && <td />}
    </tr>
  );
  const daysRow = (line: string, label: string, field: DaysField) =>
    factRow(line, label, ({ propertyId, name, [field]: days }) =>
      canWrite ? (
        <DaysInput
          key={days}
          label={`${label}, ${name}`}
          propertyId={propertyId}
          year={year}
          field={field}
          days={days}
        />
      ) : (
        days
      ),
    );
  const formRow = ({ line, label, category, amountOf }: FormLine) =>
    amountRow({
      key: line,
      line,
      label,
      amountOf,
      pathOf: category ? openTo({ category }) : line === '18' ? toDepreciation : undefined,
      className: SUMS.includes(line) ? 'sum' : '',
    });
  const list = namesOnLine19(hasTotal ? totalOf : columns).map(({ nameId, label }) =>
    amountRow({
      key: `19 ${nameId}`,
      label,
      amountOf: ({ others }) => others.find((other) => other.nameId === nameId)?.total ?? null,
      pathOf: openTo({ category: 'other', name: nameId ?? NO_NAME }),
      className: 'listed',
    }),
  );

  return (
    <table className={`sheet worksheet ${isWide ? 'schedule-e' : ''}`}>
      <thead>
        <tr>
          <th scope="col">{tx`${<span className="line">1a</span>}Property`}</th>
          {columns.map(({ propertyId, name }) => (
            <th key={propertyId} scope="col" className="number">
              <Link to={`/properties/${propertyId}`}>{name}</Link>
            </th>
          ))}
          {hasTotal && <th scope="col" className="number">{t`All together`}</th>}
        </tr>
      </thead>
      <tbody>
        {factRow('1b', t`Type of property`, ({ typeCode, typeLabel }) => (
          <>
            {typeCode}
            <span className="on-line">{say(typeLabel)}</span>
          </>
        ))}
        {daysRow('2', t`Days rented`, 'daysRented')}
        {daysRow('', t`Days you used it yourself`, 'daysPersonal')}
        {FORM_LINES.flatMap((one) => (one.line === '19' ? [formRow(one), ...list] : [formRow(one)]))}
      </tbody>
      <tfoot>
        {amountRow({
          key: 'improvements',
          label: t`Improvements you paid for, depreciated over years`,
          amountOf: ({ improvementTotal }) => nullIfNone(improvementTotal),
          pathOf: openTo({ category: 'improvement' }),
        })}
        {amountRow({
          key: 'principal',
          label: t`Loan principal and escrow, not deducted`,
          amountOf: ({ principalTotal }) => nullIfNone(principalTotal),
          pathOf: openTo({ category: 'principal' }),
        })}
        {factRow('', t`How much has a receipt`, (column) => {
          const percent = receiptPercent(column.receipts);
          if (percent === null) return null;
          if (column.receipts.without === 0) return `${percent}%`;
          return <Link to={openTo({ receipt: 'missing' })(column.propertyId)}>{percent}%</Link>;
        })}
      </tfoot>
    </table>
  );
}

const SUMS = ['20', '21'];

const toDepreciation: PathOf = (property) => (property ? `#depreciation-${property}` : '#depreciation');

function Head({ line, label }: { line: string; label: string }) {
  return (
    <th scope="row">
      <span className="line">{line}</span>
      {label}
    </th>
  );
}

function Amount({ amount, to }: { amount: string | null; to: string | undefined }) {
  if (amount === null) return <td />;
  const words = dollars(amount);
  return (
    <td className="number">
      {to === undefined ? (
        words
      ) : to.startsWith('#') ? (
        <a href={to}>{words}</a>
      ) : (
        <Link to={to}>{words}</Link>
      )}
    </td>
  );
}

type DaysField = 'daysRented' | 'daysPersonal';

interface DaysInputProps {
  label: string;
  propertyId: string;
  year: number;
  field: DaysField;
  days: number | null;
}

/** Saves when the person moves on, like a cell in a spreadsheet. */
function DaysInput({ label, propertyId, year, field, days }: DaysInputProps) {
  const saved = days === null ? '' : String(days);
  const [typed, setTyped] = useState(saved);
  const save = useAction(() =>
    op('set_tax_days', { propertyId, year, [field]: typed.trim() === '' ? null : Number(typed) }),
  );
  return (
    <>
      <input
        aria-label={label}
        className="days"
        type="number"
        min={0}
        max={366}
        placeholder={t`Days`}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={() => typed.trim() !== saved && void save.run()}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
      <Problem error={save.error} />
    </>
  );
}
