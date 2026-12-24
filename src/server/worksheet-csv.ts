import { FORM_LINES, sumOfAmounts, type TaxWorksheet } from '../shared/tax-time.ts';
import { type Cell, toCsv } from './csv.ts';

/** The year's worksheet for a spreadsheet, with a column for each property. */
export function worksheetCsv({ year, formYear, columns }: TaxWorksheet): string {
  const names = [...new Set(columns.flatMap(({ others }) => others.map(({ label }) => label)))];
  const amounts = (line: string, label: string, all: (string | null)[]): Cell[] => [
    line,
    label,
    ...all,
    sumOfAmounts(all),
  ];
  return toCsv(
    [`Line (${formYear} Schedule E)`, `Tax year ${year}`, ...columns.map(({ name }) => name), 'All together'],
    [
      ['1a', 'Address', ...columns.map(({ address }) => address)],
      ['1b', 'Type of property', ...columns.map(({ typeCode, typeLabel }) => `${typeCode} ${typeLabel}`)],
      ['2', 'Days rented', ...columns.map(({ daysRented }) => daysRented)],
      ['2', 'Days of personal use', ...columns.map(({ daysPersonal }) => daysPersonal)],
      ...FORM_LINES.map(({ line, label, amountOf }) => amounts(line, label, columns.map(amountOf))),
      [],
      ...names.map((label) =>
        amounts(
          '',
          `On line 19: ${label}`,
          columns.map(({ others }) => others.find((other) => other.label === label)?.total ?? null),
        ),
      ),
      amounts(
        '',
        'Improvements paid for this year, depreciated',
        columns.map(({ improvementTotal }) => improvementTotal),
      ),
      amounts(
        '',
        'Loan principal and escrow, not deducted',
        columns.map(({ principalTotal }) => principalTotal),
      ),
      amounts(
        '',
        'Spent with a receipt',
        columns.map(({ receipts }) => receipts.covered),
      ),
      ['', 'Another form?', ...columns.map(({ filing }) => filing.words)],
      [],
      ['', 'A worksheet from ypuf for you and your tax preparer. Not tax advice, and nothing was filed.'],
    ],
  );
}
