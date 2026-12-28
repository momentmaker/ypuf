import { describe, expect, it, vi } from 'vitest';
import { save } from '../../../src/client/box/save.ts';
import type { Change } from '../../../src/client/box/understand.ts';
import { emptyDraft } from '../../../src/client/draft.ts';

const DRAFT = { ...emptyDraft('2026-12-26', 'cedar'), amount: '84.12', category: 'supplies' as const };
const WHERE = { clusterId: 'c', propertyId: 'cedar', unitId: null };
const REPAIR: Change = {
  as: 'repair',
  propertyId: 'cedar',
  unitId: null,
  title: 'The sink leaks',
  job: 'faucet_sink',
  urgency: 'normal',
  reportedBy: null,
  reportedContact: null,
};
const BILL: Change = {
  as: 'bill',
  where: WHERE,
  title: 'Water',
  category: 'utilities',
  amount: '84',
  dueOn: '2027-01-05',
  everyMonths: null,
};

const CASES: [string, Change, unknown[], unknown[], string][] = [
  [
    'rent',
    { as: 'rent', leaseId: 'l', paidOn: '2026-12-26', amount: '1450', note: 'Zelle' },
    ['record_payment', { leaseId: 'l', paidOn: '2026-12-26', amount: '1450', note: 'Zelle' }],
    ['delete_rent_entry', { entryId: 'new' }],
    '/leases/l',
  ],
  [
    'a move',
    {
      as: 'moved out',
      leaseId: 'l',
      movedOutOn: '2026-12-26',
      before: { movedOutOn: '2027-01-15', lastRent: '500.00' },
    },
    ['end_lease', { leaseId: 'l', movedOutOn: '2026-12-26' }],
    ['end_lease', { leaseId: 'l', movedOutOn: '2027-01-15', lastRent: '500.00' }],
    '/leases/l',
  ],
  [
    'a bill that is paid',
    { as: 'paid bill', billId: 'b', clusterId: 'c', paidOn: '2026-12-26', amount: '320' },
    ['pay_bill', { billId: 'b', paidOn: '2026-12-26', amount: '320' }],
    ['delete_expense', { expenseId: 'paid' }],
    '/expenses?cluster=c&year=2026&expense=paid',
  ],
  [
    'the amount of a bill',
    { as: 'bill amount', billId: 'b', clusterId: 'c', amount: '90', before: null },
    ['update_bill', { billId: 'b', amount: '90' }],
    ['update_bill', { billId: 'b', amount: null }],
    '/bills?cluster=c',
  ],
  [
    'an expense',
    { as: 'expense', clusterId: 'c', draft: DRAFT },
    ['create_expense', expect.objectContaining({ clusterId: 'c', propertyId: 'cedar', amount: '84.12' })],
    ['delete_expense', { expenseId: 'new' }],
    '/expenses?cluster=c&year=2026&expense=new',
  ],
  [
    'a repair',
    REPAIR,
    ['create_repair', expect.objectContaining({ propertyId: 'cedar', title: 'The sink leaks' })],
    ['delete_repair', { repairId: 'new' }],
    '/repairs/new',
  ],
  [
    'a bill',
    BILL,
    ['create_bill', expect.objectContaining({ propertyId: 'cedar', title: 'Water', dueOn: '2027-01-05' })],
    ['delete_bill', { billId: 'new' }],
    '/bills?cluster=c',
  ],
];

describe('saving what the box understood', () => {
  it.each(CASES)('writes down %s', async (_, change, sent) => {
    // #given
    const send = vi.fn(async () => ({ id: 'new', expenseId: 'paid' }));
    // #when
    await save(change, send);
    // #then
    expect(send).toHaveBeenCalledExactlyOnceWith(...sent);
  });

  it.each(CASES)('takes %s back', async (_, change, _sent, undone) => {
    // #given
    const send = vi.fn(async () => ({ id: 'new', expenseId: 'paid' }));
    const { undo } = await save(change, send);
    // #when
    await undo();
    // #then
    expect(send).toHaveBeenLastCalledWith(...undone);
  });

  it.each(CASES)('says where to see %s', async (_, change, _sent, _undone, path) => {
    const { to } = await save(change, async () => ({ id: 'new', expenseId: 'paid' }));
    expect(to).toBe(path);
  });

  it('writes a bill for every rental to the whole group', async () => {
    // #given
    const send = vi.fn(async () => ({ id: 'new' }));
    // #when
    await save({ ...BILL, where: { ...WHERE, propertyId: null } }, send);
    // #then
    expect(send).toHaveBeenCalledWith('create_bill', expect.objectContaining({ clusterId: 'c' }));
  });
});
