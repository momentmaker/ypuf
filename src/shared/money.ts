const AMOUNT = /^(-?)(\d{1,9})(?:\.(\d{1,2}))?$/;

export const AMOUNT_PATTERN = AMOUNT;

export function toCents(amount: string): number {
  const match = AMOUNT.exec(amount);
  if (!match) throw new Error(`Not a dollar amount: ${amount}`);
  const [, sign, dollars, cents = ''] = match;
  const total = Number(dollars) * 100 + Number(cents.padEnd(2, '0'));
  return sign && total !== 0 ? -total : total;
}

export function fromCents(cents: number): string {
  const absolute = Math.abs(cents);
  const dollars = Math.floor(absolute / 100);
  const remainder = String(absolute % 100).padStart(2, '0');
  return `${cents < 0 ? '-' : ''}${dollars}.${remainder}`;
}
