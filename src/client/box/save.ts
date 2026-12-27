import { type Input, op } from '../api.ts';
import { whoseBill } from '../bills.ts';
import { SHARED, toFields } from '../draft.ts';
import { expensesPath } from '../links.ts';
import type { Change } from './understand.ts';

export interface Saved {
  undo: () => Promise<unknown>;
  /** Where somebody can see it. */
  to: string;
}

type Send = (name: string, input: Input) => Promise<{ id?: string; expenseId?: string }>;

const inTheBooks = (cluster: string, day: string, expense = ''): string =>
  expensesPath({ cluster, year: Number(day.slice(0, 4)), expense });

/** Writes it down, and says how to take it back. */
export async function save(change: Change, send: Send = op): Promise<Saved> {
  switch (change.as) {
    case 'rent': {
      const { leaseId, paidOn, amount, note } = change;
      const { id: entryId } = await send('record_payment', { leaseId, paidOn, amount, note });
      return { undo: () => send('delete_rent_entry', { entryId }), to: `/leases/${leaseId}` };
    }
    case 'moved out': {
      const { leaseId, movedOutOn, before } = change;
      await send('end_lease', { leaseId, movedOutOn });
      return { undo: () => send('end_lease', { leaseId, movedOutOn: before }), to: `/leases/${leaseId}` };
    }
    case 'paid bill': {
      const { billId, clusterId, paidOn, amount } = change;
      const { expenseId } = await send('pay_bill', { billId, paidOn, amount });
      return {
        undo: () => send('delete_expense', { expenseId }),
        to: inTheBooks(clusterId, paidOn, expenseId),
      };
    }
    case 'bill amount': {
      const { billId, clusterId, amount, before } = change;
      await send('update_bill', { billId, amount });
      return {
        undo: () => send('update_bill', { billId, amount: before }),
        to: `/bills?${new URLSearchParams({ cluster: clusterId })}`,
      };
    }
    case 'expense': {
      const { clusterId, draft } = change;
      const { id: expenseId } = await send('create_expense', { clusterId, ...toFields(draft) });
      return {
        undo: () => send('delete_expense', { expenseId }),
        to: inTheBooks(clusterId, draft.spentOn, expenseId),
      };
    }
    case 'repair': {
      const { as: _, ...fields } = change;
      const { id: repairId } = await send('create_repair', fields);
      return { undo: () => send('delete_repair', { repairId }), to: `/repairs/${repairId}` };
    }
    case 'bill': {
      const { where, title, category, amount, dueOn, everyMonths } = change;
      const whose = whoseBill(where.propertyId ?? SHARED, where.clusterId);
      const { id: billId } = await send('create_bill', {
        ...whose,
        title,
        category,
        amount,
        dueOn,
        everyMonths,
      });
      return {
        undo: () => send('delete_bill', { billId }),
        to: `/bills?${new URLSearchParams({ cluster: where.clusterId })}`,
      };
    }
  }
}
