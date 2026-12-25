import { html, raw } from 'hono/html';
import { CATEGORY_IDS } from '../../shared/categories.ts';
import { longDate } from '../../shared/dates.ts';
import type { BuildingFact } from '../../shared/depreciation.ts';
import { listOf } from '../../shared/format.ts';
import { dollars, fromCents } from '../../shared/money.ts';
import {
  type CostForPreparer,
  FORM_LINES,
  receiptPercent,
  sumOfAmounts,
  type TaxColumn,
} from '../../shared/tax-time.ts';
import { lineName, type PackExpense, type PackRent, type TaxPack } from './records.ts';

type Markup = ReturnType<typeof html>;

const STYLE = `:root{color:#16203a;background:#fff}
body{max-width:60rem;margin:3rem auto;padding:0 1.5rem;font:1rem/1.5 system-ui,sans-serif;font-variant-numeric:lining-nums tabular-nums}
h1,h2,h3{font-family:Marcellus,Georgia,serif;font-weight:400;line-height:1.2;text-wrap:balance}
h1{font-size:2.5rem;margin:0}h2{font-size:1.625rem;margin:3.25rem 0 .5rem}h3{font-size:1.1875rem;margin:1.75rem 0 .25rem}
p{max-width:66ch;margin:.5rem 0}.soft{color:#4c5875}
a{color:#1f4a86;text-underline-offset:2px}
ul{max-width:66ch;padding-left:1.25rem}li{margin:.4rem 0}
table{width:100%;border-collapse:collapse;margin:.5rem 0 1rem}
th,td{padding:.4rem .75rem .4rem 0;text-align:left;vertical-align:top;border-bottom:1px solid #d9e0ea}
thead th{font-size:.9375rem;font-weight:500;color:#4c5875}tbody th{font-weight:400}
.number{text-align:right;padding-right:0;padding-left:.75rem;white-space:nowrap}.day{white-space:nowrap}.line{color:#4c5875;width:2.5rem}
.sum th,.sum td{border-top:2px solid #16203a;border-bottom:0;font-weight:600}
@media print{body{margin:0;max-width:none;font-size:.8125rem}h2{break-after:avoid;margin-top:2rem}h3{break-after:avoid}tr{break-inside:avoid}a{color:inherit;text-decoration:none}}`;

/** Folders are kept apart and everything else is escaped, so a name with a # or a % still opens. */
const linkTo = (path: string): string => path.split('/').map(encodeURIComponent).join('/');

const money = (cents: number): string => dollars(fromCents(cents));
const sum = (rows: { cents: number }[]): number => rows.reduce((total, { cents }) => total + cents, 0);
const countOf = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`;

const FACT_WORDS: Record<BuildingFact, string> = {
  price: 'the purchase price',
  land_share: 'the land’s share of it',
  date: 'the day it was placed in service',
};

const PREPARER_WORDS: Record<CostForPreparer['why'], string> = {
  five_year: '5-year property',
  fifteen_year: '15-year property',
  old_rules: 'in use since before 1987, under older rules',
  unknown_kind: 'the recovery period depends on what kind of place it is',
};

const whatFor = ({ vendor, name, description }: PackExpense): string =>
  [...new Set([vendor, name, description].filter(Boolean))].join(', ') || 'No details';

const MOST_NAMED = 5;

/** Such as an inspection before the rental was bought. */
function boughtLater({ sheet, expenses }: TaxPack): PackExpense[] {
  const inColumns = new Set(sheet.columns.map(({ propertyId }) => propertyId));
  return expenses.filter(({ propertyId }) => propertyId !== null && !inColumns.has(propertyId));
}

function stillOpen(pack: TaxPack): Markup[] {
  const { sheet, expenses, receipts } = pack;
  const later = boughtLater(pack);
  const without = expenses.filter(({ id, noReceipt }) => noReceipt === 0 && !receipts.get(id)?.length);
  const biggest = without.toSorted((a, b) => b.cents - a.cents).slice(0, MOST_NAMED);
  const facts = sheet.columns.filter(({ depreciation }) => depreciation.missing.length > 0);
  const forPreparer = sheet.columns.flatMap(({ name, depreciation }) =>
    depreciation.forPreparer.map((cost) => ({ ...cost, name })),
  );
  const noRent = sheet.columns.filter(({ rent }) => rent === null).map(({ name }) => name);
  const verb = (count: number) => (count === 1 ? 'has' : 'have');
  return [
    ...(without.length > 0
      ? [
          html`<li><strong>${countOf(without.length, 'expense')} ${verb(without.length)} no receipt yet, ${money(sum(without))} in all.</strong> ${without.length > MOST_NAMED ? `They’re marked below. The biggest:` : ''}
<ul>${biggest.map((expense) => html`<li>${whatFor(expense)}, ${expense.spentOn}, ${money(expense.cents)}</li>`)}</ul></li>`,
        ]
      : []),
    ...(noRent.length > 0
      ? [
          html`<li><strong>No rent is recorded for ${listOf(noRent)}.</strong> Lines 3 and 21 are blank there.</li>`,
        ]
      : []),
    ...facts.map(
      ({ name, depreciation }) =>
        html`<li><strong>Line 18 for the building at ${name} is blank.</strong> It still needs ${listOf(depreciation.missing.map((fact) => FACT_WORDS[fact]))}.</li>`,
    ),
    ...forPreparer.map(
      ({ name, label, cost, inServiceOn, why }) =>
        html`<li><strong>${label} at ${name}, ${dollars(cost)}, isn’t on line 18.</strong> In use since ${longDate(inServiceOn)}: ${PREPARER_WORDS[why]}. This one is left to the tax preparer.</li>`,
    ),
    ...(sheet.shared
      ? [
          html`<li><strong>${countOf(sheet.shared.count, 'expense')} ${sheet.shared.count === 1 ? 'belongs' : 'belong'} to no rental, ${dollars(sheet.shared.total)} in all.</strong> The form wants each cost under a property, so they’re in no column.</li>`,
        ]
      : []),
    ...(later.length > 0
      ? [
          html`<li><strong>${countOf(later.length, 'expense')} ${later.length === 1 ? 'is' : 'are'} from before the rental was bought, ${money(sum(later))} in all.</strong> They’re in no column, and are listed at the end.</li>`,
        ]
      : []),
  ];
}

/** As many as fit across a sheet of paper. */
const COLUMNS_ACROSS = 4;

function worksheet(columns: TaxColumn[]): Markup[] {
  const groups = Array.from({ length: Math.ceil(columns.length / COLUMNS_ACROSS) }, (_, i) =>
    columns.slice(i * COLUMNS_ACROSS, (i + 1) * COLUMNS_ACROSS),
  );
  const amount = (value: string | null) =>
    html`<td class="number">${value === null || value === '0.00' ? '' : dollars(value)}</td>`;
  return groups.map((group, i) => {
    const hasTotal = columns.length > 1 && i === groups.length - 1;
    const row = (
      line: string,
      label: string,
      amountOf: (column: TaxColumn) => string | null,
      isSum = false,
    ) =>
      html`<tr class="${isSum ? 'sum' : ''}"><td class="line">${line}</td><th scope="row">${label}</th>${group.map((column) => amount(amountOf(column)))}${hasTotal ? amount(sumOfAmounts(columns.map(amountOf))) : ''}</tr>`;
    const fact = (line: string, label: string, factOf: (column: TaxColumn) => string | number | null) =>
      html`<tr><td class="line">${line}</td><th scope="row">${label}</th>${group.map((column) => html`<td class="number">${factOf(column) ?? ''}</td>`)}${hasTotal ? html`<td></td>` : ''}</tr>`;
    return html`<table>
<thead><tr><th scope="col" colspan="2"></th>${group.map(({ name }) => html`<th scope="col" class="number">${name}</th>`)}${hasTotal ? html`<th scope="col" class="number">All together</th>` : ''}</tr></thead>
<tbody>
${fact('1b', 'Type of property', ({ typeCode }) => typeCode)}
${fact('2', 'Days rented', ({ daysRented }) => daysRented)}
${fact('2', 'Days of personal use', ({ daysPersonal }) => daysPersonal)}
${FORM_LINES.map(({ line, label, amountOf }) => row(line, label, amountOf, line === '20' || line === '21'))}
${row('', 'Improvements paid for this year, depreciated', ({ improvementTotal }) => improvementTotal)}
${row('', 'Loan principal and escrow, not deducted', ({ principalTotal }) => principalTotal)}
</tbody></table>`;
  });
}

function depreciationTable({ depreciation: { items, total } }: TaxColumn): Markup | '' {
  if (items.length === 0) return '';
  return html`<h3>Line 18: Depreciation</h3>
<table>
<thead><tr><th scope="col">What</th><th scope="col">In use since</th><th scope="col" class="number">Cost</th><th scope="col" class="number">Years</th><th scope="col" class="number">Rate</th><th scope="col" class="number">This year</th></tr></thead>
<tbody>${items.map(({ label, inServiceOn, cost, years, percent, amount }) => html`<tr><th scope="row">${label}</th><td class="day">${inServiceOn}</td><td class="number">${dollars(cost)}</td><td class="number">${years}</td><td class="number">${percent}</td><td class="number">${dollars(amount)}</td></tr>`)}</tbody>
<tfoot><tr class="sum"><th scope="row" colspan="5">Total</th><td class="number">${dollars(total)}</td></tr></tfoot></table>`;
}

function expenseTables(expenses: PackExpense[], receipts: TaxPack['receipts']): Markup[] {
  const lines = Map.groupBy(expenses, ({ category }) => category);
  const proof = ({ id, noReceipt }: PackExpense) => {
    const paths = receipts.get(id) ?? [];
    if (paths.length === 0) return noReceipt === 1 ? 'There is none' : html`<strong>Missing</strong>`;
    return paths.map(
      (path, i) =>
        html`${i > 0 ? ', ' : ''}<a href="${linkTo(path)}">${paths.length === 1 ? 'Receipt' : `Receipt ${i + 1}`}</a>`,
    );
  };
  return CATEGORY_IDS.flatMap((category) => {
    const rows = lines.get(category);
    if (!rows) return [];
    return html`<h3>${lineName(category, ': ')}</h3>
<table>
<thead><tr><th scope="col">Date</th><th scope="col">Paid to, and what for</th><th scope="col">Receipt</th><th scope="col" class="number">Amount</th></tr></thead>
<tbody>${rows.map((expense) => html`<tr><td class="day">${expense.spentOn}</td><th scope="row">${whatFor(expense)}</th><td>${proof(expense)}</td><td class="number">${money(expense.cents)}</td></tr>`)}</tbody>
<tfoot><tr class="sum"><th scope="row" colspan="3">Total</th><td class="number">${money(sum(rows))}</td></tr></tfoot></table>`;
  });
}

function rentTable(rows: PackRent[]): Markup | '' {
  if (rows.length === 0) return '';
  return html`<h3>Line 3: Rents received</h3>
<table>
<thead><tr><th scope="col">Date</th><th scope="col">From</th><th scope="col">What</th><th scope="col" class="number">Amount</th></tr></thead>
<tbody>${rows.map(({ receivedOn, tenants, what, note, cents }) => html`<tr><td class="day">${receivedOn}</td><th scope="row">${tenants}</th><td>${[what, note].filter(Boolean).join(': ')}</td><td class="number">${money(cents)}</td></tr>`)}</tbody>
<tfoot><tr class="sum"><th scope="row" colspan="3">Total</th><td class="number">${money(sum(rows))}</td></tr></tfoot></table>`;
}

/** Always in English, because it's for a tax preparer. Nothing in it runs, and it loads nothing. */
export function taxPackPage(pack: TaxPack): Markup {
  const { clusterName, madeOn, sheet, expenses, rent, receipts, nameOf } = pack;
  const { year, formYear, columns } = sheet;
  const open = stillOpen(pack);
  const percent = receiptPercent(sheet.receipts);
  const shared = expenses.filter(({ propertyId }) => propertyId === null);
  const title = `Rentals in ${year}`;
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${title}</title>
<style>${raw(STYLE)}</style>
</head>
<body>
<h1>${title}</h1>
<p class="soft">${clusterName}. Made with ypuf on ${longDate(madeOn)}. A worksheet for the owner and their tax preparer, not tax advice. Nothing was filed.</p>
<p>The year laid out like Schedule E, then every rental with what came in, what went out, and a link to each receipt. The links work once the ZIP is unpacked. The same lists are here as spreadsheets.${percent === null ? '' : ` ${percent}% of what was spent has a receipt.`}</p>
${open.length > 0 ? html`<h2>Still open</h2><ul>${open}</ul>` : ''}
<h2>Schedule E, part I</h2>
${year === formYear ? '' : html`<p class="soft">Line numbers are from the ${formYear} form, and the one for ${year} may differ.</p>`}
${columns.length === 0 ? html`<p>No rentals in ${year}.</p>` : worksheet(columns)}
${columns.map(
  (column) => html`<h2>${column.name}</h2>
<p class="soft">${column.address}. ${column.typeLabel}.${column.owners.length > 0 ? ` Owned by ${listOf(column.owners.map(({ name, percent: share }) => `${name} (${share}%)`))}.` : ''}</p>
${column.filing.words ? html`<p>${column.filing.words}</p>` : ''}
${column.personalUse ? html`<p>${column.personalUse}</p>` : ''}
${rentTable(rent.filter(({ propertyId }) => propertyId === column.propertyId))}
${expenseTables(
  expenses.filter(({ propertyId }) => propertyId === column.propertyId),
  receipts,
)}
${depreciationTable(column)}`,
)}
${shared.length > 0 ? html`<h2>${nameOf(null)}</h2>${expenseTables(shared, receipts)}` : ''}
${[...Map.groupBy(boughtLater(pack), ({ propertyId }) => propertyId)].map(
  ([propertyId, rows]) =>
    html`<h2>${nameOf(propertyId)}, before it was bought</h2>${expenseTables(rows, receipts)}`,
)}
</body>
</html>`;
}
