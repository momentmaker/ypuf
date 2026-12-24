import { describe, expect, it } from 'vitest';
import { parseCsv, readDay, readStatement } from '../../src/client/statement.ts';

describe('reading a CSV', () => {
  it('keeps commas, quotes, and line breaks inside quotes', () => {
    expect(parseCsv('a,"b, ""c""\nd",e\r\n1,2,3\n')).toEqual([
      ['a', 'b, "c"\nd', 'e'],
      ['1', '2', '3'],
    ]);
  });

  it('works with tabs', () => {
    expect(parseCsv('Date\tAmount\n12/1/2026\t5')).toEqual([
      ['Date', 'Amount'],
      ['12/1/2026', '5'],
    ]);
  });
});

describe('reading a day', () => {
  it.each([
    ['2026-12-01', '2026-12-01'],
    ['12/1/2026', '2026-12-01'],
    ['12/01/26', '2026-12-01'],
    ['02/30/2026', null],
    ['Pending', null],
  ])('%s is %s', (text, day) => {
    expect(readDay(text)).toBe(day);
  });
});

describe('reading a bank statement', () => {
  it('finds a signed amount, under lines the bank adds on top', () => {
    const text = `Account,Checking 4417
,
Posting Date,Description,Amount,Type,Balance
12/02/2026,"ZELLE FROM DANA RUIZ","1,850.00",CREDIT,9000.00
12/05/2026,LOWES   #1123,-45.10,DEBIT,8954.90`;
    expect(readStatement(text)).toEqual({
      lines: [
        { postedOn: '2026-12-02', description: 'ZELLE FROM DANA RUIZ', amount: '1850.00' },
        { postedOn: '2026-12-05', description: 'LOWES #1123', amount: '-45.10' },
      ],
      skipped: 0,
    });
  });

  it('puts separate columns for money in and out together', () => {
    const text = `Date,Description,Debit,Credit
2026-12-02,ZELLE FROM DANA RUIZ,,1850.00
2026-12-05,LOWES,45.10,`;
    expect(readStatement(text)?.lines.map(({ amount }) => amount)).toEqual(['1850.00', '-45.10']);
  });

  it('says how many rows it could not read', () => {
    const text = 'Date,Description,Amount\nPending,COFFEE,-4.00\n12/05/2026,LOWES,-45.10';
    expect(readStatement(text)).toMatchObject({ skipped: 1 });
  });

  it('gives up on a file that is not a statement', () => {
    expect(readStatement('Street,City\n1 Main St,Austin')).toBeNull();
  });
});
