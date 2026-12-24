import { describe, expect, it } from 'vitest';
import { JPEG, PDF } from './samples.ts';
import {
  asAgent,
  asPerson,
  type Caller,
  createUser,
  errorCode,
  errorMessage,
  propertyInput,
  sendFile,
} from './support.ts';

const TODAY = '2026-12-23';

async function withRepair(overrides: Record<string, unknown> = {}) {
  const sam = await createUser();
  const call = asPerson(sam);
  const { clusterId } = sam;
  const property = await call('create_property', propertyInput(clusterId, { units: [{ name: 'B' }] }));
  const propertyId = property.id as string;
  const { units } = await call('get_property', { propertyId });
  const repair = await call('create_repair', { propertyId, title: 'Kitchen sink leaks', ...overrides });
  const repairId = repair.id as string;
  const look = () => call('get_repair', { repairId });
  const needs = async () => (await call('get_home', { today: TODAY })).homes[0].needs;
  return { sam, call, clusterId, propertyId, unitId: units[0].id as string, repairId, look, needs };
}

const expensesOf = async (call: Caller, clusterId: string) =>
  (await call('list_expenses', { clusterId })).expenses;

describe('a repair', () => {
  it('keeps what was entered', async () => {
    // #given
    const { call, propertyId, unitId, clusterId } = await withRepair();
    const vendor = await call('create_vendor', { clusterId, name: 'Night Owl Plumbing', trade: 'Plumber' });

    // #when
    const { id } = await call('create_repair', {
      propertyId,
      unitId,
      title: 'Toilet runs all night',
      details: 'Jiggling the handle helps.',
      job: 'toilet',
      urgency: 'low',
      vendorId: vendor.id,
      quote: '140.00',
      reportedBy: 'Dana',
      reportedContact: '512-555-0142',
    });

    // #then
    expect(await call('get_repair', { repairId: id })).toMatchObject({
      unit: 'B',
      title: 'Toilet runs all night',
      details: 'Jiggling the handle helps.',
      job: 'toilet',
      urgency: 'low',
      status: 'new',
      vendor: 'Night Owl Plumbing',
      quote: '140.00',
      cost: null,
      reportedBy: 'Dana',
      reportedContact: '512-555-0142',
      isFromSticker: false,
      isUnseen: false,
    });
  });

  it('goes from new to scheduled to done', async () => {
    // #given
    const { call, repairId, look } = await withRepair();
    const statuses = [(await look()).status];

    // #when
    await call('schedule_repair', { repairId, scheduledOn: '2026-12-28', arrival: 'between 9 and noon' });
    statuses.push((await look()).status);
    await call('finish_repair', { repairId, doneOn: '2026-12-28' });
    statuses.push((await look()).status);

    // #then
    expect(statuses).toEqual(['new', 'scheduled', 'done']);
  });

  it('refuses a unit or a vendor from somewhere else', async () => {
    // #given
    const { call, repairId } = await withRepair();
    const other = await withRepair();
    const vendor = await other.call('create_vendor', { clusterId: other.clusterId, name: 'Theirs' });

    // #when
    const withUnit = errorCode(call('update_repair', { repairId, unitId: other.unitId }));
    const withVendor = errorCode(
      call('schedule_repair', { repairId, scheduledOn: TODAY, vendorId: vendor.id }),
    );

    // #then
    expect([await withUnit, await withVendor]).toEqual(['not_found', 'not_found']);
  });

  it('lists what is urgent first, then what waits, and what is done last', async () => {
    // #given
    const { call, clusterId, propertyId, repairId } = await withRepair({ title: 'Done' });
    await call('finish_repair', { repairId, doneOn: TODAY });
    const visit = await call('create_repair', { propertyId, title: 'Has a visit' });
    await call('schedule_repair', { repairId: visit.id, scheduledOn: '2027-01-04' });
    await call('create_repair', { propertyId, title: 'Waits' });
    await call('create_repair', { propertyId, title: 'Urgent', urgency: 'urgent' });

    // #when
    const all = await call('list_repairs', { clusterId });
    const open = await call('list_repairs', { clusterId, status: 'open' });

    // #then
    const titles = (repairs: { title: string }[]) => repairs.map(({ title }) => title);
    expect(titles(all)).toEqual(['Urgent', 'Waits', 'Has a visit', 'Done']);
    expect(titles(open)).toEqual(['Urgent', 'Waits', 'Has a visit']);
  });
});

describe('finishing a repair', () => {
  it('records what it cost as an expense', async () => {
    // #given
    const { call, clusterId, propertyId, unitId, repairId, look } = await withRepair({ job: 'faucet_sink' });
    const vendor = await call('create_vendor', { clusterId, name: 'Night Owl Plumbing' });
    await call('update_repair', { repairId, vendorId: vendor.id, unitId });

    // #when
    const { expenseId } = await call('finish_repair', { repairId, doneOn: '2026-12-20', cost: '185.00' });

    // #then
    expect(await expensesOf(call, clusterId)).toMatchObject([
      {
        id: expenseId,
        propertyId,
        spentOn: '2026-12-20',
        amount: '185.00',
        category: 'repairs',
        vendor: 'Night Owl Plumbing',
        description: 'Kitchen sink leaks, Unit B',
      },
    ]);
    expect(await look()).toMatchObject({ status: 'done', doneOn: '2026-12-20', cost: '185.00', expenseId });
  });

  it.each([
    ['water_heater_new', undefined, 'improvement'],
    ['pest', undefined, 'cleaning_maintenance'],
    [null, undefined, 'repairs'],
    ['water_heater_new', 'repairs', 'repairs'],
  ])('files %s with the category %s as %s', async (job, category, expected) => {
    // #given
    const { call, clusterId, repairId } = await withRepair({ job });

    // #when
    await call('finish_repair', { repairId, doneOn: TODAY, cost: '90.00', ...(category && { category }) });

    // #then
    expect((await expensesOf(call, clusterId))[0].category).toBe(expected);
  });

  it('records no expense when it cost nothing', async () => {
    // #given
    const { call, clusterId, repairId, look } = await withRepair();

    // #when
    await call('finish_repair', { repairId, doneOn: TODAY });

    // #then
    expect(await look()).toMatchObject({ status: 'done', cost: null, expenseId: null });
    expect(await expensesOf(call, clusterId)).toEqual([]);
  });

  it('happens once, even when two people do it at the same moment', async () => {
    // #given
    const { call, clusterId, repairId } = await withRepair();
    const finish = () => errorCode(call('finish_repair', { repairId, doneOn: TODAY, cost: '90.00' }));

    // #when
    const outcomes = await Promise.all([finish(), finish()]);

    // #then
    expect(outcomes.sort()).toEqual(['conflict', 'no error']);
    expect(await expensesOf(call, clusterId)).toHaveLength(1);
  });

  it('is undone by deleting the expense', async () => {
    // #given
    const { call, repairId, look } = await withRepair();
    const { expenseId } = await call('finish_repair', { repairId, doneOn: TODAY, cost: '90.00' });

    // #when
    await call('delete_expense', { expenseId });

    // #then
    expect(await look()).toMatchObject({ status: 'new', doneOn: null, cost: null, expenseId: null });
  });

  it('follows the expense when its amount is corrected', async () => {
    // #given
    const { call, repairId, look } = await withRepair();
    const { expenseId } = await call('finish_repair', { repairId, doneOn: TODAY, cost: '90.00' });

    // #when
    await call('update_expense', { expenseId, amount: '95.00' });

    // #then
    expect((await look()).cost).toBe('95.00');
  });

  it('is taken back by reopening when it cost nothing, and points to the expense when it did', async () => {
    // #given
    const free = await withRepair();
    await free.call('finish_repair', { repairId: free.repairId, doneOn: TODAY });
    const paid = await withRepair();
    await paid.call('finish_repair', { repairId: paid.repairId, doneOn: TODAY, cost: '90.00' });

    // #when
    await free.call('reopen_repair', { repairId: free.repairId });
    const refusal = await errorMessage(paid.call('reopen_repair', { repairId: paid.repairId }));

    // #then
    expect((await free.look()).status).toBe('new');
    expect(refusal).toBe(
      'What it cost is in your expenses. Delete that expense, and the repair opens again.',
    );
  });
});

describe('what lights the house', () => {
  it('is an urgent repair, until someone is scheduled', async () => {
    // #given
    const { call, repairId, needs } = await withRepair({ urgency: 'urgent' });
    const before = await needs();

    // #when
    await call('schedule_repair', { repairId, scheduledOn: '2026-12-24' });

    // #then
    expect(before).toMatchObject([
      { kind: 'repair', recordId: repairId, title: 'Kitchen sink leaks', due: null, since: TODAY },
    ]);
    expect(await needs()).toEqual([]);
  });

  it('is not an ordinary repair the owner wrote down', async () => {
    const { needs } = await withRepair();
    expect(await needs()).toEqual([]);
  });

  it('comes before a bill that is due later', async () => {
    // #given
    const { call, propertyId, needs } = await withRepair({ urgency: 'urgent' });

    // #when
    await call('create_bill', {
      propertyId,
      title: 'Property tax',
      category: 'taxes',
      amount: '6000.00',
      dueOn: '2026-12-31',
    });

    // #then
    expect((await needs()).map(({ kind }: { kind: string }) => kind)).toEqual(['repair', 'bill']);
  });
});

describe('photos of a repair', () => {
  it('belong to the repair and its property', async () => {
    // #given
    const { call, clusterId, propertyId, repairId, look } = await withRepair();
    const { uploadUrl } = await call('create_upload', { clusterId, repairId, kind: 'photo', name: 'a.jpg' });

    // #when
    await sendFile(uploadUrl, JPEG);

    // #then
    expect(await call('list_files', { clusterId, repairId })).toMatchObject([{ propertyId, repairId }]);
    expect((await look()).photoCount).toBe(1);
  });

  it('are no longer the repair’s once they are filed with an expense', async () => {
    // #given
    const { call, clusterId, repairId } = await withRepair();
    const { uploadUrl } = await call('create_upload', { clusterId, repairId, kind: 'photo', name: 'a.jpg' });
    const { id: fileId } = await sendFile(uploadUrl, JPEG);
    const expense = await call('create_expense', {
      clusterId,
      spentOn: TODAY,
      amount: '9.00',
      category: 'supplies',
    });

    // #when
    await call('update_file', { fileId, expenseId: expense.id });

    // #then
    expect(await call('list_files', { clusterId, repairId })).toEqual([]);
  });

  it('are deleted along with it', async () => {
    // #given
    const { call, clusterId, propertyId, repairId } = await withRepair();
    const { uploadUrl } = await call('create_upload', { clusterId, repairId, kind: 'photo', name: 'a.jpg' });
    await sendFile(uploadUrl, JPEG);

    // #when
    await call('delete_repair', { repairId });

    // #then
    expect(await call('list_files', { clusterId, propertyId })).toEqual([]);
  });

  it('go to one place, not to a repair and an expense at once', async () => {
    // #given
    const { call, clusterId, repairId } = await withRepair();
    const { id: expenseId } = await call('create_expense', {
      clusterId,
      spentOn: TODAY,
      amount: '9.00',
      category: 'supplies',
    });
    const file = { clusterId, repairId, kind: 'photo', name: 'a.jpg' };

    // #when
    const code = await errorCode(call('create_upload', { ...file, expenseId }));

    // #then
    expect(code).toBe('invalid_input');
  });

  it('can’t be PDFs', async () => {
    // #given
    const { call, clusterId, repairId } = await withRepair();
    const { uploadUrl } = await call('create_upload', { clusterId, repairId, kind: 'photo', name: 'a.jpg' });

    // #when
    const code = await errorCode(sendFile(uploadUrl, PDF));

    // #then
    expect(code).toBe('invalid_input');
  });
});

describe('an agent', () => {
  it('waits for a person before it deletes a repair, and says what goes with it', async () => {
    // #given
    const { sam, call, clusterId, propertyId, repairId } = await withRepair();
    const { uploadUrl } = await call('create_upload', { clusterId, repairId, kind: 'photo', name: 'a.jpg' });
    await sendFile(uploadUrl, JPEG);

    // #when
    const parked = await asAgent(sam)('delete_repair', { repairId });

    // #then
    expect(parked).toMatchObject({
      status: 'needs_approval',
      summary: 'Delete repair Kitchen sink leaks, with 1 photo',
    });
    expect(await call('get_approval', { approvalId: parked.approvalId })).toMatchObject({
      propertyId,
      repair: { id: repairId, title: 'Kitchen sink leaks' },
    });
  });
});

describe('vendors', () => {
  it('leave their repairs and expenses behind when they are deleted', async () => {
    // #given
    const { call, clusterId, repairId, look } = await withRepair();
    const { id: vendorId } = await call('create_vendor', { clusterId, name: 'Night Owl Plumbing' });
    await call('update_repair', { repairId, vendorId });
    await call('finish_repair', { repairId, doneOn: TODAY, cost: '90.00' });

    // #when
    await call('delete_vendor', { vendorId });

    // #then
    expect(await look()).toMatchObject({ vendorId: null, vendor: null, cost: '90.00' });
    expect(await expensesOf(call, clusterId)).toMatchObject([{ vendor: 'Night Owl Plumbing' }]);
  });
});
