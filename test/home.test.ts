import { describe, expect, it } from 'vitest';
import { JPEG } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  type Caller,
  createUser,
  errorCode,
  propertyInput,
  sendFile,
  type TestUser,
} from './support.ts';

const TODAY = '2026-12-23';

const homeOf = (call: Caller) => call('get_home', { today: TODAY });

async function streetWith(...streets: string[]) {
  const sam = await createUser();
  const call = asPerson(sam);
  const ids: string[] = [];
  for (const street of streets) {
    ids.push((await call('create_property', propertyInput(sam.clusterId, { street }))).id);
  }
  const [first = '', second = '', third = ''] = ids;
  return { sam, call, first, second, third };
}

const addBill = (call: Caller, propertyId: string, dueOn: string, amount = '100.00') =>
  call('create_bill', { propertyId, title: 'Property tax', category: 'taxes', amount, dueOn });

const addExpense = (call: Caller, sam: TestUser, fields: Record<string, unknown>) =>
  call('create_expense', {
    clusterId: sam.clusterId,
    spentOn: '2026-12-09',
    amount: '1890.00',
    category: 'improvement',
    description: 'Water heater',
    ...fields,
  });

async function addReceipt(call: Caller, sam: TestUser, attachment: Record<string, unknown> = {}) {
  const link = await call('create_upload', {
    clusterId: sam.clusterId,
    kind: 'receipt',
    name: 'receipt.jpg',
    ...attachment,
  });
  return sendFile(link.uploadUrl, JPEG);
}

describe('what needs the owner', () => {
  it('is nothing for a new property', async () => {
    const { call } = await streetWith('1 Quiet St');
    expect((await homeOf(call)).homes).toMatchObject([{ street: '1 Quiet St', role: 'admin', needs: [] }]);
  });

  it('includes a bill due soon, but not one that is months away', async () => {
    const { call, first } = await streetWith('1 Tax St');
    await addBill(call, first, '2027-01-31', '6214.80');
    await addBill(call, first, '2027-09-01');
    expect((await homeOf(call)).homes[0].needs).toMatchObject([
      { kind: 'bill', title: 'Property tax', amount: '6214.80', due: '2027-01-31' },
    ]);
  });

  it('still includes a bill that is late', async () => {
    const { call, first } = await streetWith('1 Late St');
    await addBill(call, first, '2026-11-01');
    expect((await homeOf(call)).homes[0].needs).toHaveLength(1);
  });

  it('drops a bill once it is paid', async () => {
    const { call, first } = await streetWith('1 Paid St');
    const bill = await addBill(call, first, '2027-01-31');
    await call('pay_bill', { billId: bill.id, paidOn: TODAY });
    expect((await homeOf(call)).homes[0].needs).toEqual([]);
  });

  it('includes an improvement with no receipt until one is attached', async () => {
    const { sam, call, first } = await streetWith('1 Heater St');
    const expense = await addExpense(call, sam, { propertyId: first });
    expect((await homeOf(call)).homes[0].needs).toMatchObject([
      { kind: 'receipt', id: expense.id, title: 'Water heater', amount: '1890.00' },
    ]);
    await addReceipt(call, sam, { expenseId: expense.id });
    expect((await homeOf(call)).homes[0].needs).toEqual([]);
  });

  it('stops asking for a receipt the owner does not have', async () => {
    const { sam, call, first } = await streetWith('1 Lost St');
    const expense = await addExpense(call, sam, { propertyId: first });
    await call('update_expense', { expenseId: expense.id, noReceipt: true });
    expect((await homeOf(call)).homes[0].needs).toEqual([]);
  });

  it('does not nag about receipts for everyday costs', async () => {
    const { sam, call, first } = await streetWith('1 Everyday St');
    await addExpense(call, sam, { propertyId: first, category: 'repairs' });
    expect((await homeOf(call)).homes[0].needs).toEqual([]);
  });

  it('does not ask for a receipt for money that came back', async () => {
    const { sam, call, first } = await streetWith('1 Refund St');
    await addExpense(call, sam, { propertyId: first, amount: '-250.00' });
    expect((await homeOf(call)).homes[0].needs).toEqual([]);
  });

  it("puts an agent's request at the house it is about", async () => {
    const { sam, call, first, second } = await streetWith('1 First St', '2 Second St');
    const expense = await addExpense(call, sam, { propertyId: second, category: 'repairs' });
    const { approvalId } = await asAgent(sam)('delete_expense', { expenseId: expense.id });
    const { homes, mailbox } = await homeOf(call);
    expect(homes[0]).toMatchObject({
      id: second,
      needs: [{ kind: 'request', id: approvalId, agent: 'Claude' }],
    });
    expect(homes[1]).toMatchObject({ id: first, needs: [] });
    expect(mailbox.requests).toEqual([]);
  });

  it("puts an agent's other requests in the mailbox", async () => {
    const { sam, call } = await streetWith('1 First St');
    await asAgent(sam)('invite_member', {
      clusterId: sam.clusterId,
      email: 'partner@example.com',
      role: 'viewer',
    });
    expect((await homeOf(call)).mailbox.requests).toMatchObject([{ kind: 'request', agent: 'Claude' }]);
  });

  it('drops a request once it is decided or too old', async () => {
    const { sam, call, first } = await streetWith('1 First St');
    await asAgent(sam)('delete_property', { propertyId: first });
    const later = asPerson(sam, { now: new Date('2027-01-05T18:00:00Z') });
    expect((await homeOf(later)).homes[0].needs).toEqual([]);
    const [request] = (await homeOf(call)).homes[0].needs;
    await call('decide_approval', { approvalId: request.id, approve: false });
    expect((await homeOf(call)).homes[0].needs).toEqual([]);
  });

  it('puts receipts that are not filed yet, and invitations, in the mailbox', async () => {
    const { sam, call, first } = await streetWith('1 First St');
    const ana = await createUser('Ana');
    await asPerson(ana)('invite_member', { clusterId: ana.clusterId, email: sam.email, role: 'viewer' });
    await addReceipt(call, sam);
    await addReceipt(call, sam, { propertyId: first });
    expect((await homeOf(call)).mailbox).toMatchObject({
      unfiledReceipts: 1,
      invitations: [{ clusterName: 'My rentals', role: 'viewer', invitedBy: 'Ana' }],
    });
  });

  it('puts the nearest deadline first, then the largest amount, then quiet houses', async () => {
    const { call, first, second, third } = await streetWith('1 Quiet St', '2 Small St', '3 Large St');
    await addBill(call, second, '2027-01-31', '10.00');
    await addBill(call, third, '2027-01-31', '9000.00');
    const order = (await homeOf(call)).homes.map((home: { id: string }) => home.id);
    expect(order).toEqual([third, second, first]);
    await addBill(call, second, '2027-01-02', '5.00');
    expect((await homeOf(call)).homes[0]).toMatchObject({
      id: second,
      needs: [{ amount: '5.00' }, { amount: '10.00' }],
    });
  });
});

describe('how the year is going', () => {
  it('adds up this year for each property', async () => {
    const { sam, call, first } = await streetWith('1 Year St');
    const spend = (category: string, amount: string, spentOn = '2026-03-01') =>
      addExpense(call, sam, { propertyId: first, category, amount, spentOn, noReceipt: true });
    await spend('taxes', '6102.44');
    await spend('insurance', '1910.00');
    await spend('repairs', '1284.60');
    await spend('improvement', '300.00');
    await spend('utilities', '85.00');
    await spend('repairs', '999.00', '2025-12-31');
    const home = await homeOf(call);
    expect(home.year).toBe(2026);
    expect(home.homes[0].spent).toEqual({
      total: '9682.04',
      taxes: '6102.44',
      insurance: '1910.00',
      repairs: '1284.60',
      everythingElse: '385.00',
    });
  });
});

describe('who sees what', () => {
  it('shows a shared cluster with the role the person has there', async () => {
    const { sam } = await streetWith('1 Shared St');
    const ana = await createUser('Ana');
    await addMember(sam.clusterId, ana, 'viewer');
    expect((await homeOf(asPerson(ana))).homes).toMatchObject([{ street: '1 Shared St', role: 'viewer' }]);
  });

  it("never shows a stranger's property, bill, receipt, or request", async () => {
    const { sam, call, first } = await streetWith('1 Private St');
    await addBill(call, first, '2027-01-31');
    await addReceipt(call, sam);
    await asAgent(sam)('delete_property', { propertyId: first });
    const stranger = await createUser('Stranger');
    expect(await homeOf(asPerson(stranger))).toMatchObject({
      homes: [],
      mailbox: { unfiledReceipts: 0, requests: [], invitations: [] },
    });
  });

  it('says how many more properties fit', async () => {
    const { call } = await streetWith('1 Room St');
    expect(await homeOf(call)).toMatchObject({ propertyLimit: 3, propertiesUsed: 1 });
  });
});

describe('looking at one request', () => {
  it('says who asks and what for', async () => {
    const { sam, call, first } = await streetWith('1 Request St');
    const { approvalId } = await asAgent(sam)('delete_property', { propertyId: first });
    expect(await call('get_approval', { approvalId })).toMatchObject({
      id: approvalId,
      agent: 'Claude',
      person: 'Sam',
      personId: sam.id,
      status: 'pending',
      summary: 'Delete 1 Request St, Round Rock',
    });
  });

  it('runs out at the same moment on the home screen', async () => {
    const { sam, call, first } = await streetWith('1 Request St');
    const { approvalId } = await asAgent(sam)('delete_property', { propertyId: first });
    const { expiresAt } = await call('get_approval', { approvalId });
    expect((await homeOf(call)).homes[0].needs[0].due).toBe(expiresAt);
  });
});

describe('how a house is drawn', () => {
  const house = { style: 'two_story', walls: '#b5654a', roof: '#4a4450', door: '#2f7f86', trees: 'oak' };

  it('is saved with the property and shown on the street', async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    await call('create_property', propertyInput(sam.clusterId, { house }));
    expect((await homeOf(call)).homes[0].house).toEqual(house);
  });

  it('can be changed by an agent that was shown a photo', async () => {
    const { sam, call, first } = await streetWith('1 Photo St');
    await asAgent(sam)('update_property', { propertyId: first, house });
    expect((await call('get_property', { propertyId: first })).house).toEqual(house);
  });

  it.each([
    { ...house, walls: 'red;background:url(//evil.example)' },
    { ...house, style: 'castle' },
    { ...house, script: 'x' },
  ])('refuses anything but known shapes and plain colors', async (bad) => {
    const { call, first } = await streetWith('1 Bad St');
    expect(await errorCode(call('update_property', { propertyId: first, house: bad }))).toBe('invalid_input');
  });
});
