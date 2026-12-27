import { readAmount } from '../shared/format.ts';
import { plural, t } from '../shared/translate.ts';

export interface StatementLine {
  postedOn: string;
  description: string;
  amount: string;
}

export interface Statement {
  lines: StatementLine[];
  /** Rows under the heading that couldn't be read. */
  skipped: number;
}

export function parseCsv(text: string): string[][] {
  const separator = [',', ';', '\t']
    .map((mark) => ({ mark, count: text.slice(0, 2000).split(mark).length }))
    .toSorted((a, b) => b.count - a.count)[0]?.mark;
  const rows: string[][] = [[]];
  let cell = '';
  let isQuoted = false;
  const endCell = () => {
    rows.at(-1)?.push(cell.trim());
    cell = '';
  };
  const characters = [...text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')];
  for (const [i, character] of characters.entries()) {
    if (character === '"') {
      const isSecondOfTwo: boolean = !isQuoted && characters[i - 1] === '"';
      if (isSecondOfTwo) cell += '"';
      isQuoted = !isQuoted;
    } else if (character === separator && !isQuoted) {
      endCell();
    } else if (character === '\n' && !isQuoted) {
      endCell();
      rows.push([]);
    } else {
      cell += character;
    }
  }
  endCell();
  return rows.filter((row) => row.some((value) => value !== ''));
}

/** Reads 2026-12-01, 12/1/2026, and 12/01/26. */
export function readDay(text: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const [, year, month, day] = iso ?? [];
  const american = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/.exec(text);
  const parts = iso
    ? [year, month, day]
    : american && [american[3]?.padStart(4, '20'), american[1], american[2]];
  if (!parts) return null;
  const date = parts.map((part) => String(part).padStart(2, '0')).join('-');
  return new Date(`${date}T00:00:00Z`).toJSON()?.slice(0, 10) === date ? date : null;
}

const HEADINGS = {
  date: /^(posted|posting|transaction|trans\.?|booking|effective)?\s*date$|^date posted$/i,
  description: /^(description|memo|payee|name|details|transaction|merchant)/i,
  amount: /^(amount|transaction amount)/i,
  moneyIn: /^(credit|deposit|money in|paid in)/i,
  moneyOut: /^(debit|withdrawal|money out|paid out|charge)/i,
};

type Columns = Record<keyof typeof HEADINGS, number>;

function findColumns(row: string[]): Columns | null {
  const at = (heading: RegExp) => row.findIndex((cell) => heading.test(cell));
  const columns = Object.fromEntries(
    Object.entries(HEADINGS).map(([name, heading]) => [name, at(heading)]),
  ) as Columns;
  const hasAmount = columns.amount >= 0 || (columns.moneyIn >= 0 && columns.moneyOut >= 0);
  return columns.date >= 0 && columns.description >= 0 && hasAmount ? columns : null;
}

function amountIn(row: string[], { amount, moneyIn, moneyOut }: Columns): string | null {
  if (amount >= 0) return readAmount(row[amount] ?? '');
  const received = readAmount(row[moneyIn] ?? '');
  if (received !== null && Number(received) !== 0) return received.replace('-', '');
  const spent = readAmount(row[moneyOut] ?? '');
  return spent === null ? null : `-${spent.replace('-', '')}`;
}

/** Reads the CSV that a US bank exports. Null when there is no heading row with a date, a description, and an amount. */
export function readStatement(text: string): Statement | null {
  const rows = parseCsv(text);
  const headingAt = rows.findIndex((row) => findColumns(row) !== null);
  const columns = findColumns(rows[headingAt] ?? []);
  if (!columns) return null;
  const read = rows.slice(headingAt + 1).map((row): StatementLine | null => {
    const postedOn = readDay(row[columns.date] ?? '');
    const amount = amountIn(row, columns);
    const description = (row[columns.description] ?? '').replace(/\s+/g, ' ').slice(0, 200);
    if (!postedOn || amount === null || Number(amount) === 0 || !description) return null;
    return { postedOn, description, amount };
  });
  const lines = read.filter((line) => line !== null);
  return { lines, skipped: read.length - lines.length };
}

export interface Imported {
  added: number;
  alreadyHere: number;
  skipped: number;
}

export function importedWords({ added, alreadyHere, skipped }: Imported): string {
  return [
    t`Added ${plural(added, 'line')}.`,
    alreadyHere > 0 && (alreadyHere === 1 ? t`1 was already here.` : t`${alreadyHere} were already here.`),
    skipped > 0 && t`Couldn’t read ${plural(skipped, 'row')}.`,
  ]
    .filter(Boolean)
    .join(' ');
}
