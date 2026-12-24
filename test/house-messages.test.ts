import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { sendWhatRulesAllow } from '../src/server/house-messages.ts';
import type { DueMessage } from '../src/shared/house-rules.ts';
import type { LeaseDetail } from '../src/shared/records.ts';
import {
  addMember,
  asPerson,
  contextFor,
  createUser,
  leaseInput,
  propertyInput,
  sentEmails,
} from './support.ts';

/** Ten in the morning in Austin, on December 23. Rent was due on the 1st. */
const MORNING = new Date('2026-12-23T16:17:00Z');
const NIGHT = new Date('2026-12-24T03:17:00Z');
const DAY = 24 * 60 * 60 * 1000;
const later = (days: number, from = MORNING) => new Date(from.getTime() + days * DAY);

interface Rules {
  reminderDays?: number | null;
  tellsOfVisits?: boolean;
  warnsOfFreeze?: boolean;
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM house_rules').run();
});

async function setUp({ reminderDays = null, tellsOfVisits = false, warnsOfFreeze = false }: Rules = {}) {
  const sam = await createUser('Sam Rivera');
  const { clusterId } = sam;
  const call = asPerson(sam, { now: MORNING });
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  const lease = leaseInput(propertyId, { startsOn: '2026-12-01', countFrom: '2026-12-01' });
  const { id: leaseId } = await call('create_lease', lease);
  const rules = { clusterId, reminderDays, tellsOfVisits, warnsOfFreeze, repairs: null, notes: null };
  await call('set_house_rules', rules);
  const run = (now = MORNING, vars = {}) => {
    const { actor: _, ...base } = contextFor({ userId: '', agentName: null, canWrite: false }, now, vars);
    return sendWhatRulesAllow(base);
  };
  /** The emails one run sends to this lease's tenant. */
  const emailsFrom = async (now?: Date, vars?: object) => {
    const before = sentEmails.length;
    await run(now, vars);
    return sentEmails.slice(before);
  };
  const messages = async (): Promise<LeaseDetail['messages']> =>
    (await call('get_lease', { leaseId })).messages;
  const preview = async (changes: Rules): Promise<DueMessage[]> =>
    call('preview_messages', {
      clusterId,
      reminderDays: null,
      tellsOfVisits: false,
      warnsOfFreeze: false,
      ...changes,
    });
  return { sam, clusterId, call, propertyId, leaseId, run, emailsFrom, messages, preview };
}

async function book({ call, clusterId, propertyId }: Awaited<ReturnType<typeof setUp>>, arrival = '9 to 11') {
  const { id: vendorId } = await call('create_vendor', { clusterId, name: 'Ray' });
  const { id: repairId } = await call('create_repair', { propertyId, title: 'Sink leaks' });
  await call('schedule_repair', { repairId, vendorId, scheduledOn: '2026-12-28', arrival });
  return repairId as string;
}

describe('a rent reminder nobody has to send', () => {
  it('goes out by email, in the owner’s name, once rent is late enough', async () => {
    const { emailsFrom } = await setUp({ reminderDays: 3 });
    expect(await emailsFrom()).toMatchObject([
      {
        to: ['dana@example.com'],
        subject: 'Rent for 100 Test Creek Dr',
        fromName: 'Sam Rivera',
        text: expect.stringContaining('$1,850.00 in rent has been open since December 1'),
      },
    ]);
  });

  it('waits until then', async () => {
    const { emailsFrom } = await setUp({ reminderDays: 25 });
    expect([await emailsFrom(), await emailsFrom(later(4))].map(({ length }) => length)).toEqual([0, 1]);
  });

  it('never goes out without the rule', async () => {
    const { emailsFrom } = await setUp();
    expect(await emailsFrom()).toEqual([]);
  });

  it('waits for the morning', async () => {
    const { emailsFrom } = await setUp({ reminderDays: 3 });
    expect(await emailsFrom(NIGHT)).toEqual([]);
  });

  it('comes again after five days, and three times in all', async () => {
    const { emailsFrom } = await setUp({ reminderDays: 3 });
    const counts: number[] = [];
    for (const day of [0, 1, 5, 6, 10, 15, 20]) counts.push((await emailsFrom(later(day))).length);
    expect(counts).toEqual([1, 0, 1, 0, 1, 0, 0]);
  });

  it('stops as soon as the rent is in', async () => {
    const { call, leaseId, emailsFrom } = await setUp({ reminderDays: 3 });
    await call('record_payment', { leaseId, paidOn: '2026-12-22', amount: '1850.00' });
    expect(await emailsFrom()).toEqual([]);
  });

  it('counts one the owner just sent by text', async () => {
    // #given
    const { call, leaseId, emailsFrom } = await setUp({ reminderDays: 3 });
    const tenants = [{ name: 'Dana Ruiz', email: 'dana@example.com', phone: '(512) 555-0147' }];
    await call('update_lease', { leaseId, tenants });
    const about = { kind: 'late_rent' };
    const { id: messageId } = await call('draft_usual_message', { leaseId, about });
    // #when
    await call('text_message', { messageId });
    // #then
    expect(await emailsFrom()).toEqual([]);
  });

  it('is on the record: who sent it, and which rule let it', async () => {
    const { call, clusterId, emailsFrom, messages } = await setUp({ reminderDays: 3 });
    await emailsFrom();
    const [entry] = await call('list_activity', { clusterId, isByHouseRule: true });
    expect(entry).toMatchObject({ agent: 'ypuf', houseRule: 'Rent reminders, 3 days after it was due' });
    expect(await messages()).toMatchObject([{ agent: 'ypuf', sentBy: 'email' }]);
  });

  it('isn’t tried for a tenant without an email address', async () => {
    const { call, leaseId, emailsFrom, messages } = await setUp({ reminderDays: 3 });
    await call('update_lease', { leaseId, tenants: [{ name: 'Dana Ruiz' }] });
    expect([await emailsFrom(), await messages()]).toEqual([[], []]);
  });

  it('is never sent from a demo', async () => {
    const { emailsFrom, messages } = await setUp({ reminderDays: 3 });
    expect([await emailsFrom(MORNING, { DEMO: 'on' }), await messages()]).toEqual([[], []]);
  });

  it('is signed by whoever wrote the rule, and by another admin once they left', async () => {
    // #given
    const { sam, clusterId, emailsFrom } = await setUp({ reminderDays: 3 });
    const ana = await createUser('Ana Cruz');
    await addMember(clusterId, ana, 'admin');
    // #when
    const [first] = await emailsFrom();
    await env.DB.prepare('DELETE FROM memberships WHERE user_id = ?').bind(sam.id).run();
    const [second] = await emailsFrom(later(5));
    // #then
    expect([first?.fromName, second?.fromName]).toEqual(['Sam Rivera', 'Ana Cruz']);
  });
});

describe('telling tenants who’s coming', () => {
  it('happens once a repair has a day, and only once', async () => {
    const rental = await setUp({ tellsOfVisits: true });
    await book(rental);
    const [first, again] = [await rental.emailsFrom(), await rental.emailsFrom(later(1))];
    expect(first).toMatchObject([
      { text: expect.stringContaining('Ray comes to 100 Test Creek Dr on Monday') },
    ]);
    expect(again).toEqual([]);
  });

  it('happens again when the day changes', async () => {
    const rental = await setUp({ tellsOfVisits: true });
    const repairId = await book(rental);
    await rental.emailsFrom();
    await rental.call('schedule_repair', { repairId, scheduledOn: '2026-12-29' });
    expect(await rental.emailsFrom()).toMatchObject([{ text: expect.stringContaining('Tuesday') }]);
  });

  it('leaves it to the owner when the time says more than a time', async () => {
    const rental = await setUp({ tellsOfVisits: true });
    await book(rental, 'after lunch, and bring $200 in cash');
    expect(await rental.emailsFrom()).toEqual([]);
  });
});

describe('looking before turning a rule on', () => {
  it('shows who would hear from ypuf now, and every word', async () => {
    const { preview, leaseId } = await setUp();
    expect(await preview({ reminderDays: 3 })).toMatchObject([
      {
        leaseId,
        place: '100 Test Creek Dr',
        tenants: ['Dana Ruiz'],
        to: ['dana@example.com'],
        subject: 'Rent for 100 Test Creek Dr',
        body: expect.stringContaining('Hi Dana,'),
      },
    ]);
  });

  it('sends nothing, and leaves nothing behind', async () => {
    const { preview, messages } = await setUp();
    const before = sentEmails.length;
    await preview({ reminderDays: 3 });
    expect([sentEmails.length - before, await messages()]).toEqual([0, []]);
  });

  it('is nobody when nothing is ticked', async () => {
    const { preview } = await setUp();
    expect(await preview({})).toEqual([]);
  });

  it('says who can’t be reached by email', async () => {
    const { call, leaseId, preview } = await setUp();
    await call('update_lease', { leaseId, tenants: [{ name: 'Dana Ruiz' }] });
    expect(await preview({ reminderDays: 3 })).toMatchObject([{ tenants: ['Dana Ruiz'], to: [] }]);
  });
});
