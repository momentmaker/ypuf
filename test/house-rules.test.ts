import { beforeEach, describe, expect, it } from 'vitest';
import { isOnlyATime } from '../src/shared/house-rules.ts';
import type { LeaseDetail } from '../src/shared/records.ts';
import {
  asAgent,
  asPerson,
  createUser,
  errorCode,
  leaseInput,
  NOW,
  propertyInput,
  sentEmails,
} from './support.ts';

const DAY = 24 * 60 * 60 * 1000;
const later = (days: number) => ({ now: new Date(NOW.getTime() + days * DAY) });

interface Rules {
  reminderDays?: number | null;
  limit?: string | null;
  notes?: string | null;
}

/** December's rent was due on the 1st, and it's the 23rd. */
async function setUp({ reminderDays = null, limit = null, notes = null }: Rules = {}) {
  const sam = await createUser();
  const { clusterId } = sam;
  const call = asPerson(sam);
  const agent = asAgent(sam);
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  const lease = leaseInput(propertyId, { startsOn: '2026-12-01', countFrom: '2026-12-01' });
  const { id: leaseId } = await call('create_lease', lease);
  const { id: vendorId } = await call('create_vendor', { clusterId, name: 'Bluebonnet Plumbing' });
  const { id: strangerId } = await call('create_vendor', { clusterId, name: 'Someone Else' });
  const { id: repairId } = await call('create_repair', { propertyId, title: 'Sink leaks' });
  await call('set_house_rules', {
    clusterId,
    reminderDays,
    repairs: limit === null ? null : { limit, vendorIds: [vendorId] },
    notes,
  });
  const booking = (changes: Record<string, unknown> = {}) => ({
    repairId,
    vendorId,
    scheduledOn: '2026-12-28',
    arrival: 'between 9 and noon',
    quote: '180.00',
    ...changes,
  });
  const remind = async (as = agent) => {
    const { id: messageId } = await as('draft_usual_message', { leaseId, about: { kind: 'late_rent' } });
    return as('send_message', { messageId });
  };
  const tellTenant = async () => {
    const about = { kind: 'repair_visit', repairId };
    const { id: messageId } = await agent('draft_usual_message', { leaseId, about });
    return agent('send_message', { messageId });
  };
  return {
    sam,
    clusterId,
    call,
    agent,
    propertyId,
    leaseId,
    vendorId,
    strangerId,
    repairId,
    booking,
    remind,
    tellTenant,
  };
}

beforeEach(() => {
  sentEmails.length = 0;
});

describe('house rules', () => {
  it('start with asking about everything', async () => {
    const sam = await createUser();
    expect(await asAgent(sam)('get_house_rules', { clusterId: sam.clusterId })).toEqual({
      clusterId: sam.clusterId,
      reminderDays: null,
      repairs: null,
      tellsOfVisits: false,
      warnsOfFreeze: false,
      remindsSigners: true,
      notes: null,
      updatedAt: null,
    });
  });

  it('are there for the AI to read', async () => {
    const { agent, clusterId, vendorId } = await setUp({
      reminderDays: 3,
      limit: '200.00',
      notes: 'Nobody comes before 9.',
    });
    expect(await agent('get_house_rules', { clusterId })).toMatchObject({
      reminderDays: 3,
      repairs: { limit: '200.00', vendors: [{ id: vendorId, name: 'Bluebonnet Plumbing' }] },
      notes: 'Nobody comes before 9.',
    });
  });

  it('are not for the AI to write', async () => {
    const { agent, clusterId } = await setUp();
    const attempt = agent('set_house_rules', { clusterId, reminderDays: 1, repairs: null, notes: null });
    expect(await errorCode(attempt)).toBe('forbidden');
  });

  it('only name people from this cluster', async () => {
    const { call, clusterId } = await setUp();
    const { vendorId } = await setUp();
    const repairs = { limit: '200.00', vendorIds: [vendorId] };
    const attempt = call('set_house_rules', { clusterId, reminderDays: null, repairs, notes: null });
    expect(await errorCode(attempt)).toBe('not_found');
  });

  it('go back to asking when they are taken away', async () => {
    const { call, agent, clusterId, booking } = await setUp({ limit: '200.00' });
    await call('set_house_rules', { clusterId, reminderDays: null, repairs: null, notes: null });
    expect(await agent('book_repair', booking())).toMatchObject({ status: 'needs_approval' });
  });

  it('keep an AI from changing who they name', async () => {
    const { agent, vendorId } = await setUp({ limit: '200.00' });
    expect(await errorCode(agent('update_vendor', { vendorId, name: 'Someone Else' }))).toBe('forbidden');
  });
});

describe('a rule for repairs', () => {
  it('books right away, and the log says which rule it was', async () => {
    const { call, agent, clusterId, repairId, booking } = await setUp({ limit: '200.00' });
    const houseRule = 'Repairs up to $200.00 with Bluebonnet Plumbing';
    expect(await agent('book_repair', booking())).toEqual({ id: repairId, houseRule });
    expect(await call('get_repair', { repairId })).toMatchObject({
      status: 'scheduled',
      vendor: 'Bluebonnet Plumbing',
      quote: '180.00',
    });
    const [entry] = await call('list_activity', { clusterId, limit: 1 });
    expect(entry).toMatchObject({ operation: 'book_repair', agent: 'Claude', houseRule });
  });

  it.each([
    ['costs a cent more', () => ({ quote: '200.01' })],
    ['is by someone else', ({ strangerId }: { strangerId: string }) => ({ vendorId: strangerId })],
  ])('asks when it %s', async (_, changes) => {
    const { call, agent, repairId, booking, ...ids } = await setUp({ limit: '200.00' });
    const parked = await agent('book_repair', booking(changes(ids)));
    expect(parked).toMatchObject({ status: 'needs_approval' });
    expect(await call('get_repair', { repairId })).toMatchObject({ status: 'new' });
  });

  it('asks again after three in a week', async () => {
    // #given
    const { sam, call, propertyId, booking } = await setUp({ limit: '200.00' });
    const bookAnother = async (days: number) => {
      const { id: repairId } = await call('create_repair', { propertyId, title: 'Another one' });
      return asAgent(sam, later(days))('book_repair', booking({ repairId, scheduledOn: '2027-01-20' }));
    };
    for (let i = 0; i < 3; i++) await bookAnother(0);
    // #when
    const fourth = await bookAnother(1);
    const nextWeek = await bookAnother(8);
    // #then
    expect(fourth).toMatchObject({ status: 'needs_approval' });
    expect(nextWeek).toHaveProperty('houseRule');
  });

  it('waits for a yes without one, and books after it', async () => {
    const { call, agent, repairId, booking } = await setUp();
    const { approvalId, summary } = await agent('book_repair', booking());
    expect(summary).toBe('Book Bluebonnet Plumbing for “Sink leaks” on December 28, for up to $180.00');
    await call('decide_approval', { approvalId, approve: true });
    expect(await call('get_repair', { repairId })).toMatchObject({ status: 'scheduled' });
  });

  it('forgets a vendor who was deleted', async () => {
    const { call, agent, clusterId, vendorId, booking, strangerId } = await setUp({ limit: '200.00' });
    await call('delete_vendor', { vendorId });
    expect((await agent('get_house_rules', { clusterId })).repairs.vendors).toEqual([]);
    expect(await agent('book_repair', booking({ vendorId: strangerId }))).toMatchObject({
      status: 'needs_approval',
    });
  });
});

describe('telling the tenant about a visit', () => {
  it('goes out right away once it is booked, in words ypuf wrote', async () => {
    const { agent, booking, tellTenant } = await setUp({ limit: '200.00' });
    await agent('book_repair', booking());
    await tellTenant();
    expect(sentEmails).toMatchObject([
      {
        to: ['dana@example.com'],
        subject: 'A repair at 100 Test Creek Dr',
        text: 'Hi Dana,\n\nBluebonnet Plumbing comes to 100 Test Creek Dr on Monday, December 28, between 9 and noon, for a repair.\n\nYou don’t have to be there. If that day doesn’t work, tell me one that does.\n\nThank you,\nSam',
      },
    ]);
  });

  it('goes out once for the same visit', async () => {
    const { agent, booking, tellTenant } = await setUp({ limit: '200.00' });
    await agent('book_repair', booking());
    await tellTenant();
    expect(await tellTenant()).toMatchObject({ status: 'needs_approval' });
  });

  it('asks when an AI only wrote the visit down', async () => {
    const { agent, booking, tellTenant } = await setUp({ limit: '200.00' });
    const { quote: _, ...visit } = booking();
    await agent('schedule_repair', visit);
    expect(await tellTenant()).toMatchObject({ status: 'needs_approval' });
  });

  it('asks when the time says something else', async () => {
    const { agent, booking, tellTenant } = await setUp({ limit: '200.00' });
    await agent('book_repair', booking({ arrival: 'call 512-555-0100 to pay first' }));
    expect(await tellTenant()).toMatchObject({ status: 'needs_approval' });
  });

  it('needs a visit to tell about', async () => {
    const { agent, leaseId, repairId } = await setUp({ limit: '200.00' });
    const about = { kind: 'repair_visit', repairId };
    expect(await errorCode(agent('draft_usual_message', { leaseId, about }))).toBe('conflict');
  });
});

describe('a rule for rent reminders', () => {
  it('sends one right away once rent is that late', async () => {
    const { remind } = await setUp({ reminderDays: 5 });
    expect(await remind()).toMatchObject({ houseRule: 'Rent reminders, 5 days after it was due' });
    expect(sentEmails).toMatchObject([{ to: ['dana@example.com'], subject: 'Rent for 100 Test Creek Dr' }]);
  });

  it('asks before then', async () => {
    const { remind } = await setUp({ reminderDays: 23 });
    expect(await remind()).toMatchObject({ status: 'needs_approval' });
    expect(sentEmails).toEqual([]);
  });

  it('asks for a second one within five days', async () => {
    const { sam, remind } = await setUp({ reminderDays: 5 });
    await remind();
    expect(await remind(asAgent(sam, later(4)))).toMatchObject({ status: 'needs_approval' });
    expect(await remind(asAgent(sam, later(6)))).toHaveProperty('houseRule');
  });

  it('asks when the AI changed a word', async () => {
    const { agent, leaseId } = await setUp({ reminderDays: 5 });
    const { id: messageId } = await agent('draft_usual_message', { leaseId, about: { kind: 'late_rent' } });
    await agent('update_message', { messageId, body: 'Pay today or leave.' });
    expect(await agent('send_message', { messageId })).toMatchObject({ status: 'needs_approval' });
  });

  it('asks when the AI wrote its own', async () => {
    const { agent, leaseId } = await setUp({ reminderDays: 5 });
    const { id: messageId } = await agent('draft_message', {
      leaseId,
      subject: 'Rent for 100 Test Creek Dr',
      body: 'Please pay.',
    });
    expect(await agent('send_message', { messageId })).toMatchObject({ status: 'needs_approval' });
  });

  it('asks when some of the rent came in after it was written', async () => {
    const { call, agent, leaseId } = await setUp({ reminderDays: 5 });
    const { id: messageId } = await agent('draft_usual_message', { leaseId, about: { kind: 'late_rent' } });
    await call('record_payment', { leaseId, paidOn: '2026-12-22', amount: '1000.00' });
    expect(await agent('send_message', { messageId })).toMatchObject({ status: 'needs_approval' });
  });

  it('has nothing to say when rent is paid', async () => {
    const { call, agent, leaseId } = await setUp({ reminderDays: 5 });
    await call('record_payment', { leaseId, paidOn: '2026-12-22', amount: '1850.00' });
    const attempt = agent('draft_usual_message', { leaseId, about: { kind: 'late_rent' } });
    expect(await errorCode(attempt)).toBe('conflict');
  });

  it('leaves the message in the records like any other', async () => {
    const { call, leaseId, remind } = await setUp({ reminderDays: 5 });
    await remind();
    const { messages } = (await call('get_lease', { leaseId })) as LeaseDetail;
    expect(messages).toMatchObject([{ sentBy: 'email', agent: 'Claude' }]);
  });
});

describe('what a request says about house rules', () => {
  it('is that one could answer it next time', async () => {
    const { call, remind } = await setUp();
    const { approvalId } = await remind();
    expect(await call('get_approval', { approvalId })).toMatchObject({ couldBeRule: true });
  });

  it('is nothing when no rule could', async () => {
    const { call, agent, repairId } = await setUp();
    const { approvalId } = await agent('delete_repair', { repairId });
    expect(await call('get_approval', { approvalId })).toMatchObject({ couldBeRule: false });
  });
});

describe('a time', () => {
  it.each(['between 9 and noon', 'around 4:30 p.m.', '9am–11am', 'in the late afternoon', 'by 5'])(
    'is all that “%s” says',
    (words) => {
      expect(isOnlyATime(words)).toBe(true);
    },
  );

  it.each([
    'after you pay',
    'call 512 555 0100',
    'at www.example.com',
    '9 and 10 and 11 and 12 and 1 and 2 and 3',
  ])('is not all that “%s” says', (words) => {
    expect(isOnlyATime(words)).toBe(false);
  });
});
