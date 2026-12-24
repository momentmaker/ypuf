import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { EmailMessage } from '../src/server/context.ts';
import { execute } from '../src/server/execute.ts';
import { sendDueReports } from '../src/server/report-emails.ts';
import { nextMonday } from '../src/server/time-zones.ts';
import { managerWords, moneyWords } from '../src/shared/report.ts';
import {
  addMember,
  asAgent,
  asPerson,
  type Caller,
  contextFor,
  createUser,
  errorCode,
  leaseInput,
  propertyInput,
  type TestUser,
} from './support.ts';

const HOUR = 60 * 60 * 1000;
const CHICAGO = 'America/Chicago';
/** Tests run on a Wednesday. This is the next Monday, 7 in the morning in Texas. */
const MONDAY = new Date('2026-12-28T13:00:00.000Z');

async function setUp() {
  const sam = await createUser();
  const call = asPerson(sam);
  const property = await call('create_property', propertyInput(sam.clusterId, { nickname: 'Creek house' }));
  const lease = await call('create_lease', leaseInput(property.id));
  const pay = (paidOn: string, amount = '1850.00') =>
    call('record_payment', { leaseId: lease.id, paidOn, amount });
  const spend = (spentOn: string, amount: string, fields: Record<string, unknown> = {}) =>
    call('create_expense', {
      clusterId: sam.clusterId,
      propertyId: property.id,
      spentOn,
      amount,
      category: 'repairs',
      ...fields,
    });
  return { sam, call, property, lease, pay, spend };
}

const reportOf = (call: Caller, input: Record<string, unknown> = {}) => call('get_report', input);

describe('the seven days it covers', () => {
  it('end today, where the person is', async () => {
    const sam = await createUser();
    const lateEvening = new Date('2026-12-24T03:00:00.000Z');
    const report = await reportOf(asPerson(sam, { now: lateEvening }), { timeZone: CHICAGO });
    expect(report).toMatchObject({ from: '2026-12-17', through: '2026-12-23' });
  });

  it('can end on an earlier day', async () => {
    const report = await reportOf(asPerson(await createUser()), { through: '2026-12-20' });
    expect(report).toMatchObject({ from: '2026-12-14', through: '2026-12-20' });
  });

  it('need a time zone that exists', async () => {
    const sam = await createUser();
    expect(await errorCode(reportOf(asPerson(sam), { timeZone: 'Texas/Travis' }))).toBe('invalid_input');
  });
});

describe('the money', () => {
  it('has the rent that came in, and nothing from before', async () => {
    const { call, pay, lease } = await setUp();
    await pay('2026-12-16', '1000.00');
    await pay('2026-12-17', '850.00');
    await pay('2026-12-23');
    const { rent } = await reportOf(call);
    expect(rent).toMatchObject({
      total: '2700.00',
      count: 2,
      lines: [
        { leaseId: lease.id, who: 'Dana Ruiz', place: 'Creek house', amount: '850.00', on: '2026-12-17' },
        { amount: '1850.00', on: '2026-12-23' },
      ],
    });
  });

  it('names the unit', async () => {
    const { sam, call } = await setUp();
    const duplex = await call('create_property', propertyInput(sam.clusterId, { street: '2 Two St' }));
    const { units } = await call('set_units', {
      propertyId: duplex.id,
      units: [{ name: 'A' }, { name: 'B' }],
    });
    const lease = await call('create_lease', leaseInput(duplex.id, { unitId: units[1].id }));
    await call('record_payment', { leaseId: lease.id, paidOn: '2026-12-20', amount: '900.00' });
    expect((await reportOf(call)).rent.lines).toMatchObject([{ place: '2 Two St, Unit B' }]);
  });

  it('leaves out fees and credits, which are not money that came in', async () => {
    const { call, lease } = await setUp();
    await call('add_charge', { leaseId: lease.id, kind: 'credit', on: '2026-12-20', amount: '50.00' });
    expect((await reportOf(call)).rent).toEqual({ total: '0.00', count: 0, lines: [] });
  });

  it('has what was spent, the biggest first', async () => {
    const { sam, call, spend } = await setUp();
    await spend('2026-12-18', '80.00', { description: 'Smoke detectors' });
    await spend('2026-12-19', '240.00', { vendor: 'Night Owl Plumbing' });
    await spend('2026-12-01', '999.00');
    await call('create_expense', {
      clusterId: sam.clusterId,
      spentOn: '2026-12-20',
      amount: '12.00',
      category: 'supplies',
    });
    expect((await reportOf(call)).spent).toMatchObject({
      total: '332.00',
      count: 3,
      lines: [
        { what: 'Night Owl Plumbing', place: 'Creek house', amount: '240.00' },
        { what: 'Smoke detectors', amount: '80.00' },
        { what: 'Supplies', place: null, amount: '12.00' },
      ],
    });
  });

  it('has a payment with several parts once', async () => {
    const { sam, call, property } = await setUp();
    await call('create_payment', {
      clusterId: sam.clusterId,
      propertyId: property.id,
      spentOn: '2026-12-18',
      amount: '1000.00',
      vendor: 'First Bank',
      parts: [
        { category: 'mortgage_interest', amount: '600.00' },
        { category: 'principal', amount: '400.00' },
      ],
    });
    expect((await reportOf(call)).spent).toMatchObject({
      total: '1000.00',
      count: 1,
      lines: [{ what: 'First Bank', amount: '1000.00' }],
    });
  });

  it('counts everything, but lists only the first twenty', async () => {
    const { call, spend } = await setUp();
    for (let i = 0; i < 21; i += 1) await spend('2026-12-18', '10.00');
    const { spent } = await reportOf(call);
    expect([spent.total, spent.count, spent.lines.length]).toEqual(['210.00', 21, 20]);
  });

  it('leaves out other people’s rentals', async () => {
    const { spend } = await setUp();
    await spend('2026-12-18', '80.00');
    expect((await reportOf(asPerson(await createUser()))).spent.count).toBe(0);
  });

  it('has the rentals that others share', async () => {
    const { sam, spend } = await setUp();
    await spend('2026-12-18', '80.00');
    const kim = await createUser('Kim');
    await addMember(sam.clusterId, kim, 'viewer');
    expect((await reportOf(asPerson(kim))).spent.count).toBe(1);
  });
});

describe('the repairs', () => {
  it('has the new ones, and the ones that got fixed', async () => {
    const { sam, call, property } = await setUp();
    const before = asPerson(sam, { now: new Date('2026-12-01T18:00:00.000Z') });
    const report = (as: Caller, title: string) =>
      as('create_repair', { propertyId: property.id, title, urgency: 'normal' });
    await report(before, 'Old and open');
    const old = await report(before, 'Old and fixed');
    await report(call, 'New');
    await call('finish_repair', { repairId: old.id, doneOn: '2026-12-22', cost: '240.00' });
    expect((await reportOf(call)).repairs).toMatchObject({
      count: 2,
      lines: [
        { title: 'Old and fixed', place: 'Creek house', doneOn: '2026-12-22', cost: '240.00' },
        { title: 'New', doneOn: null, cost: null },
      ],
    });
  });
});

describe('what the AI did', () => {
  it('is told apart from what the person did', async () => {
    const { sam, property } = await setUp();
    await asAgent(sam)('create_repair', { propertyId: property.id, title: 'Gate sticks', urgency: 'low' });
    expect((await reportOf(asPerson(sam))).agents).toMatchObject({
      count: 1,
      lines: [{ agent: 'Claude', summary: 'Add repair Gate sticks' }],
    });
  });

  it('counts the evening, when it is already tomorrow in UTC', async () => {
    const { sam, property } = await setUp();
    const evening = { now: new Date('2026-12-24T03:00:00.000Z') };
    await asAgent(sam, evening)('update_property', { propertyId: property.id, nickname: 'Creek' });
    const report = await reportOf(asPerson(sam, evening), { timeZone: CHICAGO });
    expect(report.agents.count).toBe(1);
  });

  it('leaves out what tenants reported, which no AI did', async () => {
    const { sam, property } = await setUp();
    const sticker = { userId: sam.id, agentName: 'Unit sticker', canWrite: true };
    await execute(contextFor(sticker), 'create_repair', {
      propertyId: property.id,
      title: 'Leak',
      urgency: 'normal',
    });
    expect((await reportOf(asPerson(sam))).agents.count).toBe(0);
  });

  it('leaves out what it did after those days', async () => {
    const { sam, property } = await setUp();
    await asAgent(sam)('update_property', { propertyId: property.id, nickname: 'Creek' });
    const report = await reportOf(asPerson(sam), { through: '2026-12-20' });
    expect(report.agents).toEqual({ count: 0, lines: [] });
  });
});

describe('what is open', () => {
  it('is what is open now, whichever days the report covers', async () => {
    const { call, property } = await setUp();
    await call('create_bill', {
      propertyId: property.id,
      title: 'Tax',
      category: 'taxes',
      dueOn: '2027-01-31',
    });
    const { open } = await reportOf(call, { through: '2026-12-20' });
    expect(open).toMatchObject([{ propertyId: property.id, place: 'Creek house' }]);
    expect(open[0].needs).toContainEqual(expect.objectContaining({ kind: 'bill', title: 'Tax' }));
  });
});

describe('the words', () => {
  const some = (total: string) => ({ total, count: 1, lines: [] });
  const none = { total: '0.00', count: 0, lines: [] };

  it.each([
    [some('3700.00'), some('240.00'), '$3,700.00 came in, and $240.00 went out.'],
    [some('3700.00'), none, '$3,700.00 came in, and nothing went out.'],
    [none, some('240.00'), '$240.00 went out. No rent came in.'],
    [none, none, 'No money came in or went out.'],
  ])('sum up the money', (rent, spent, words) => {
    expect(moneyWords({ rent, spent })).toBe(words);
  });

  it('say what a manager would have kept', () => {
    expect(managerWords({ rent: some('3705.50') })).toContain('kept $370.55 of the rent');
  });

  it('don’t bring up a manager without rent', () => {
    expect(managerWords({ rent: none })).toBeNull();
  });
});

describe('Monday morning', () => {
  it.each([
    ['midweek', '2026-12-23T18:00:00Z', CHICAGO, '2026-12-28T13:00:00.000Z'],
    ['farther east', '2026-12-23T18:00:00Z', 'America/New_York', '2026-12-28T12:00:00.000Z'],
    ['early on a Monday', '2026-12-28T12:59:00Z', CHICAGO, '2026-12-28T13:00:00.000Z'],
    ['once it has come', '2026-12-28T13:00:00Z', CHICAGO, '2027-01-04T13:00:00.000Z'],
    ['when it’s already Monday in UTC only', '2026-12-28T03:00:00Z', CHICAGO, '2026-12-28T13:00:00.000Z'],
    ['after the clocks change', '2027-03-10T18:00:00Z', CHICAGO, '2027-03-15T12:00:00.000Z'],
    ['the day after they change back', '2027-11-06T18:00:00Z', CHICAGO, '2027-11-08T13:00:00.000Z'],
  ])('is found %s', (_when, now, timeZone, expected) => {
    expect(nextMonday(new Date(now), timeZone).toISOString()).toBe(expected);
  });
});

describe('the report by email', () => {
  /** Every test shares one database, so each one starts with nobody else due. */
  beforeEach(() => env.DB.prepare('DELETE FROM report_emails').run());

  const turnOn = (call: Caller, timeZone = CHICAGO) => call('set_report_email', { isOn: true, timeZone });

  async function hourlyRun(now: Date, options: { fail?: string[]; vars?: Partial<Cloudflare.Env> } = {}) {
    const sent: EmailMessage[] = [];
    const { actor: _, ...base } = contextFor(
      { userId: '', agentName: null, canWrite: false },
      now,
      options.vars,
    );
    const problem = await sendDueReports({
      ...base,
      sendEmail: async (message) => {
        if (options.fail?.includes(String(message.to))) throw new Error('The mail is down');
        sent.push(message);
      },
    }).catch((error: unknown) => error);
    return { sent, problem };
  }

  const withSomethingToSay = async (user: TestUser) => {
    const property = await asPerson(user)('create_property', propertyInput(user.clusterId));
    await asPerson(user)('create_repair', { propertyId: property.id, title: 'Sink', urgency: 'urgent' });
    return user;
  };

  it('is off until the person turns it on', async () => {
    const { call } = await setUp();
    expect((await reportOf(call)).email).toBeNull();
  });

  it('says when the next one comes', async () => {
    const { sam, call } = await setUp();
    await turnOn(call);
    expect((await reportOf(call)).email).toEqual({
      to: sam.email,
      timeZone: CHICAGO,
      nextAt: MONDAY.toISOString(),
    });
  });

  it('can be turned on by an AI', async () => {
    const { sam, call } = await setUp();
    await turnOn(asAgent(sam));
    expect((await reportOf(call)).email).not.toBeNull();
  });

  it('moves with the person', async () => {
    const { call } = await setUp();
    await turnOn(call);
    await turnOn(call, 'America/New_York');
    expect((await reportOf(call)).email.nextAt).toBe('2026-12-28T12:00:00.000Z');
  });

  it('can’t be turned on twice', async () => {
    const { call } = await setUp();
    await turnOn(call);
    expect(await errorCode(turnOn(call))).toBe('conflict');
  });

  it('can be turned off', async () => {
    const { call } = await setUp();
    await turnOn(call);
    await call('set_report_email', { isOn: false });
    expect((await hourlyRun(MONDAY)).sent).toEqual([]);
  });

  it('goes to whoever asked for it, on Monday and not before', async () => {
    const { sam, call, pay } = await setUp();
    await pay('2026-12-22');
    await turnOn(call);
    const early = await hourlyRun(new Date(MONDAY.getTime() - HOUR));
    const { sent } = await hourlyRun(MONDAY);
    expect([early.sent.length, sent.map(({ to }) => to)]).toEqual([0, [sam.email]]);
  });

  it('covers Monday to Sunday', async () => {
    const { call, pay } = await setUp();
    await pay('2026-12-20', '1.00');
    await pay('2026-12-21', '20.00');
    await pay('2026-12-27', '300.00');
    await pay('2026-12-28', '4000.00');
    await turnOn(call);
    const { sent } = await hourlyRun(MONDAY);
    expect(sent[0]?.text).toContain('$320.00 came in');
  });

  it('goes out once', async () => {
    const sam = await withSomethingToSay(await createUser());
    await turnOn(asPerson(sam));
    await hourlyRun(MONDAY);
    const again = await hourlyRun(new Date(MONDAY.getTime() + HOUR));
    const nextWeek = await hourlyRun(new Date('2027-01-04T13:00:00.000Z'));
    expect([again.sent.length, nextWeek.sent.length]).toEqual([0, 1]);
  });

  it('stays quiet after a week with nothing in it', async () => {
    const sam = await createUser();
    await turnOn(asPerson(sam));
    const { sent } = await hourlyRun(MONDAY);
    expect(sent).toEqual([]);
    expect((await reportOf(asPerson(sam))).email.nextAt).toBe('2027-01-04T13:00:00.000Z');
  });

  it('tries again in an hour when the mail is down, without keeping it from others', async () => {
    const sam = await withSomethingToSay(await createUser());
    const kim = await withSomethingToSay(await createUser('Kim'));
    await turnOn(asPerson(sam));
    await turnOn(asPerson(kim));
    const first = await hourlyRun(MONDAY, { fail: [sam.email] });
    const second = await hourlyRun(new Date(MONDAY.getTime() + HOUR));
    expect(first.problem).toBeInstanceOf(AggregateError);
    expect([first.sent, second.sent].map((sent) => sent.map(({ to }) => to))).toEqual([
      [kim.email],
      [sam.email],
    ]);
  });

  it('waits for the next Monday once this one is over', async () => {
    const sam = await withSomethingToSay(await createUser());
    await turnOn(asPerson(sam));
    await hourlyRun(new Date('2026-12-29T05:30:00.000Z'), { fail: [sam.email] });
    expect((await reportOf(asPerson(sam))).email.nextAt).toBe('2027-01-04T13:00:00.000Z');
  });

  it('never leaves a demo', async () => {
    const sam = await withSomethingToSay(await createUser());
    await turnOn(asPerson(sam));
    expect((await hourlyRun(MONDAY, { vars: { DEMO: 'on' } })).sent).toEqual([]);
  });

  it('puts what matters in the subject', async () => {
    const { call, pay, spend, property } = await setUp();
    await pay('2026-12-01', '1850.00');
    await pay('2026-12-22');
    await spend('2026-12-23', '240.00');
    await call('create_repair', { propertyId: property.id, title: 'Sink', urgency: 'urgent' });
    await turnOn(call);
    const { sent } = await hourlyRun(MONDAY);
    expect(sent[0]?.subject).toMatch(/^Your week: \$1,850\.00 in, \$240\.00 out, \d things? open$/);
  });

  it('shows names as they are written, and never as part of the page', async () => {
    const { call, property } = await setUp();
    await call('create_repair', { propertyId: property.id, title: '<b>Sink</b> & tub', urgency: 'urgent' });
    await turnOn(call);
    const [email] = (await hourlyRun(MONDAY)).sent;
    expect(email?.html).toContain('&lt;b>Sink&lt;/b> &amp; tub');
    expect(email?.text).toContain('<b>Sink</b> & tub');
  });

  it('says how to stop it', async () => {
    const sam = await withSomethingToSay(await createUser());
    await turnOn(asPerson(sam));
    const [email] = (await hourlyRun(MONDAY)).sent;
    expect(email?.text).toContain(`${env.APP_URL}/report#email`);
  });

  it('never swears', async () => {
    const sam = await withSomethingToSay(await createUser());
    await turnOn(asPerson(sam));
    const [email] = (await hourlyRun(MONDAY)).sent;
    expect(`${email?.subject}${email?.text}${email?.html}`).not.toMatch(/unf|f\*/i);
  });
});
