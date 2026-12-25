import { downloadZip } from 'client-zip';
import { CATEGORIES } from '../../shared/categories.ts';
import { fromCents } from '../../shared/money.ts';
import type { AccountContext } from '../context.ts';
import { toCsv } from '../csv.ts';
import { openStored } from '../export.ts';
import { worksheetCsv } from '../worksheet-csv.ts';
import { taxPackPage } from './page.ts';
import { gatherTaxPack, type TaxPack } from './records.ts';

function expensesCsv({ expenses, receipts, nameOf }: TaxPack): string {
  return toCsv(
    ['Date', 'Rental', 'Line', 'Category', 'Paid to', 'What for', 'Note', 'Amount', 'Receipts'],
    expenses.map((expense) => [
      expense.spentOn,
      nameOf(expense.propertyId),
      CATEGORIES[expense.category].scheduleELine,
      CATEGORIES[expense.category].label,
      expense.vendor,
      expense.name,
      expense.description,
      fromCents(expense.cents),
      receipts.get(expense.id)?.join('; ') || (expense.noReceipt === 1 ? 'There is none' : 'Missing'),
    ]),
  );
}

function rentCsv({ rent, nameOf }: TaxPack): string {
  return toCsv(
    ['Date', 'Rental', 'From', 'What', 'Amount', 'Note'],
    rent.map(({ receivedOn, propertyId, tenants, what, cents, note }) => [
      receivedOn,
      nameOf(propertyId),
      tenants,
      what,
      fromCents(cents),
      note,
    ]),
  );
}

/** One download for whoever does the taxes: a page to open first, the worksheet, and everything behind it. */
export async function taxPack(ctx: AccountContext, clusterId: string, year: number): Promise<Response> {
  const { pack, files } = await gatherTaxPack(ctx, clusterId, year);
  const records = [
    { name: 'Start here.html', input: String(await taxPackPage(pack)) },
    { name: 'Schedule E worksheet.csv', input: worksheetCsv(pack.sheet) },
    { name: 'Expenses.csv', input: expensesCsv(pack) },
    { name: 'Rent received.csv', input: rentCsv(pack) },
  ];

  async function* contents() {
    for (const record of records) yield { ...record, lastModified: ctx.now };
    for (const file of files) {
      const opened = await openStored(ctx.files, file);
      yield 'note' in opened
        ? { name: opened.path, input: opened.note, lastModified: ctx.now }
        : {
            name: opened.path,
            input: opened.stored.body,
            size: opened.stored.size,
            lastModified: file.addedAt,
          };
    }
  }

  return new Response(downloadZip(contents()).body, {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="ypuf-taxes-${year}.zip"`,
    },
  });
}
