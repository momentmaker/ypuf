import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { applyChange } from '../src/server/run.ts';
import { forgetOldVisits } from '../src/server/visits.ts';
import { JPEG } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  type Caller,
  contextFor,
  createUser,
  errorCode,
  NOW,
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

describe('what can wait', () => {
  const waits = async (call: Caller, today = TODAY) =>
    (await call('get_home', { today })).homes[0].needs.map(
      ({ waitsUntil }: { waitsUntil: string | null }) => waitsUntil,
    );

  it('comes with the day that ypuf brings it up, and with null once that is here', async () => {
    const { call, first } = await streetWith('1 Tax St');
    await addBill(call, first, '2027-01-31');
    expect([await waits(call), await waits(call, '2027-01-17')]).toEqual([['2027-01-17'], [null]]);
  });

  it('is up to the owner, on every device, and to nobody else', async () => {
    // #given
    const { sam, call, first } = await streetWith('1 Late St');
    await addBill(call, first, '2026-12-20');
    const { id } = (await homeOf(call)).homes[0].needs[0];
    const ana = await createUser();
    await addMember(sam.clusterId, ana, 'manager');
    // #when
    await call('put_off_needs', { needs: [`bill:${id}`], until: '2026-12-24' });
    // #then
    const forAna = asPerson(ana);
    expect([await waits(call), await waits(call, '2026-12-24'), await waits(forAna)]).toEqual([
      ['2026-12-24'],
      [null],
      [null],
    ]);
  });

  it('comes back when the owner takes that back', async () => {
    const { call, first } = await streetWith('1 Late St');
    await addBill(call, first, '2026-12-20');
    const { id } = (await homeOf(call)).homes[0].needs[0];
    await call('put_off_needs', { needs: [`bill:${id}`], until: '2026-12-24' });
    await call('put_off_needs', { needs: [`bill:${id}`], until: null });
    expect(await waits(call)).toEqual([null]);
  });

  it('can be the mailbox', async () => {
    const { sam, call } = await streetWith('1 Mail St');
    await addReceipt(call, sam);
    const before = (await homeOf(call)).mailbox.waitsUntil;
    await call('put_off_needs', { needs: ['mailbox'], until: '2026-12-24' });
    expect([before, (await homeOf(call)).mailbox.waitsUntil]).toEqual([null, '2026-12-24']);
  });

  it('is a day of its own for a bill that covers every property', async () => {
    // #given
    const { sam, call } = await streetWith('1 Shared St');
    await call('create_bill', {
      clusterId: sam.clusterId,
      title: 'Umbrella insurance',
      category: 'insurance',
      amount: '400.00',
      dueOn: '2027-01-20',
    });
    // #when
    const { mailbox } = await homeOf(call);
    // #then
    expect([mailbox.waitsUntil, mailbox.bills]).toMatchObject([null, [{ waitsUntil: '2027-01-13' }]]);
  });

  it.each([
    ['2026-12-01', 'invalid_input'],
    ['2027-03-01', 'invalid_input'],
    ['2027-01-10', 'no error'],
  ])('can’t wait forever, or until a day that is over: %s', async (until, outcome) => {
    const { call } = await streetWith('1 Some St');
    expect(await errorCode(call('put_off_needs', { needs: ['bill:x'], until }))).toBe(outcome);
  });

  it('is forgotten once its day is long over', async () => {
    const { sam, call } = await streetWith('1 Some St');
    await call('put_off_needs', { needs: ['bill:x'], until: '2026-12-24' });
    await forgetOldVisits(env.DB, new Date('2026-12-30T00:00:00Z'));
    const left = await env.DB.prepare('SELECT count(*) AS count FROM put_off WHERE user_id = ?')
      .bind(sam.id)
      .first('count');
    expect(left).toBe(0);
  });
});

describe('what happened by itself', () => {
  it('has what ypuf and the owner’s AI did since yesterday, and nothing that a person did', async () => {
    // #given
    const { sam, call } = await streetWith('1 Some St');
    const did = async (agentName: string, summary: string, now = NOW) => {
      const actor = { userId: sam.id, agentName, canWrite: true };
      const statement = env.DB.prepare('UPDATE clusters SET name = name WHERE id = ?').bind(sam.clusterId);
      const change = {
        statements: [statement] as [D1PreparedStatement],
        refused: new Error('nothing'),
        summary,
        targetId: sam.clusterId,
        result: null,
      };
      await applyChange(contextFor(actor, now), 'test', change as never, sam.clusterId);
    };
    // #when
    await did('Autopay', 'Pay bill Mortgage, $1,074.55');
    await did('Claude', 'Add expense $20.00');
    await did('Unit sticker', 'Report a repair');
    await did('Autopay', 'Pay bill HOA dues', new Date('2026-12-20T18:00:00Z'));
    // #then
    const { handled } = await homeOf(call);
    expect(handled.map(({ agent, summary }: { agent: string; summary: string }) => [agent, summary])).toEqual(
      [
        ['Claude', 'Add expense $20.00'],
        ['Autopay', 'Pay bill Mortgage, $1,074.55'],
      ],
    );
  });
});
