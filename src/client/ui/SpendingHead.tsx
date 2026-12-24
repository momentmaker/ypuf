import type { SpendingRow } from '../spending.ts';

/** What a row of spending is: a line of the form, or the owner's own name with its line under it. */
export function SpendingHead({ row, isYours }: { row: SpendingRow; isYours: boolean }) {
  if (!isYours) {
    return (
      <th scope="row">
        <span className="line">{row.line}</span>
        {row.label}
      </th>
    );
  }
  return (
    <th scope="row">
      {row.label}
      <span className="on-line">{row.line}</span>
    </th>
  );
}
