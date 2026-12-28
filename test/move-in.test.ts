import { describe, expect, it } from 'vitest';
import { type MoveInFacts, type MoveInStep, moveInSteps } from '../src/shared/move-in.ts';
import type { LeaseDetail } from '../src/shared/records.ts';
import { asAgent, asPerson, createUser, errorCode, leaseInput, NOW, propertyInput } from './support.ts';

const NEW: MoveInFacts = {
  state: 'TX',
  startsOn: '2027-01-03',
  enteredOn: '2026-12-20',
  isRenewal: false,
  isRenewed: false,
  movedOutOn: null,
  yearBuilt: 1999,
  depositCents: 185_000,
  isRentPaid: false,
  rekeyedOn: null,
  ticks: {},
  papers: [],
};
const TODAY = '2026-12-24';
const stepsFor = (facts: Partial<MoveInFacts> = {}, today = TODAY) =>
  moveInSteps({ ...NEW, ...facts }, today);
const namesFor = (...from: Parameters<typeof stepsFor>) => stepsFor(...from).map(({ what }) => what);
const doneIn = (steps: MoveInStep[]) => steps.filter(({ isDone }) => isDone).map(({ what }) => what);
const paper = (more: Partial<MoveInFacts['papers'][number]> = {}) => ({
  id: 'p1',
  paper: 'lease' as const,
  title: 'Residential lease',
  sentOn: '2026-12-21',
  hasBooklet: false,
  isSigned: true,
  signedOn: '2026-12-22',
  ...more,
});

describe('what is left before someone moves in', () => {
  it('has nothing about lead or a deposit when there is none', () => {
    expect([namesFor(), namesFor({ depositCents: 0 })]).toEqual([
      ['lease', 'deposit', 'rent', 'locks', 'alarms', 'walk', 'keys'],
      ['lease', 'rent', 'locks', 'alarms', 'walk', 'keys'],
    ]);
  });

  it.each([
    [1977, true],
    [1978, false],
    [null, true],
  ])('asks for the lead booklet for a home from %s: %s', (yearBuilt, isAsked) => {
    expect(namesFor({ yearBuilt }).includes('booklet')).toBe(isAsked);
  });

  it.each([
    ['a renewal', { isRenewal: true }],
    ['a lease that was renewed', { isRenewed: true }],
    ['tenants who left', { movedOutOn: '2026-12-23' }],
    ['tenants who lived there before ypuf', { startsOn: '2026-12-12' }],
  ])('is empty for %s', (_, facts) => {
    expect(namesFor(facts)).toEqual([]);
  });

  it('goes away 30 days after the first day', () => {
    expect([namesFor({}, '2027-02-02').length, namesFor({}, '2027-02-03').length]).toEqual([7, 0]);
  });

  it('ticks off by itself what ypuf knows', () => {
    const steps = stepsFor({
      isRentPaid: true,
      rekeyedOn: '2026-12-23',
      papers: [paper(), paper({ id: 'p2', paper: 'walk', title: 'Move-in condition' })],
    });
    expect(doneIn(steps)).toEqual(['lease', 'rent', 'locks', 'walk']);
  });

  it('takes a person’s word for what happened on paper', () => {
    const ticks = { rent: { on: '2026-12-23' }, walk: { on: '2027-01-03' } };
    expect(doneIn(stepsFor({ ticks }))).toEqual(['rent', 'walk']);
  });

  it('leads to a paper that somebody still has to sign', () => {
    const [lease] = stepsFor({ papers: [paper({ isSigned: false, signedOn: null })] });
    expect(lease).toMatchObject({ what: 'lease', isDone: false, signingId: 'p1' });
  });

  it.each([
    ['Lease 2027', true],
    ['Rental Agreement', true],
    ['Lease addendum for pets', false],
    ['HOA rules', false],
  ])('takes the owner’s own “%s” for the lease: %s', (title, isLease) => {
    expect(doneIn(stepsFor({ papers: [paper({ paper: 'own', title })] })).includes('lease')).toBe(isLease);
  });

  it('says by when the locks have to be changed, and which law says so', () => {
    const locks = stepsFor().find(({ what }) => what === 'locks');
    expect(locks).toMatchObject({ due: '2027-01-10', law: { cite: 'Texas Property Code 92.156' } });
  });
});

describe('ticking off a step', () => {
  const setUp = async () => {
    const sam = await createUser();
    const call = asPerson(sam);
    const { id: propertyId } = await call(
      'create_property',
      propertyInput(sam.clusterId, { yearBuilt: 1999 }),
    );
    const { id: leaseId } = await call(
      'create_lease',
      leaseInput(propertyId, { startsOn: '2027-01-03', endsOn: '2028-01-02', countFrom: undefined }),
    );
    const today = NOW.toISOString().slice(0, 10);
    const steps = async (): Promise<MoveInStep[]> =>
      ((await call('get_lease', { leaseId, today })) as LeaseDetail).moveIn;
    const stepOf = async (what: string) => (await steps()).find((step) => step.what === what);
    return { sam, call, propertyId, leaseId, steps, stepOf };
  };

  it('keeps the day, and what was handed over', async () => {
    // #given
    const { call, leaseId, stepOf } = await setUp();
    // #when
    await call('check_move_in', {
      leaseId,
      what: 'keys',
      on: '2027-01-03',
      note: '2 keys and 1 garage remote',
    });
    // #then
    expect(await stepOf('keys')).toMatchObject({
      isDone: true,
      isTicked: true,
      doneOn: '2027-01-03',
      note: '2 keys and 1 garage remote',
    });
  });

  it('ticks off the first rent by itself once the days of that month are paid', async () => {
    // #given
    const { call, leaseId, stepOf } = await setUp();
    // #when
    await call('record_payment', { leaseId, paidOn: '2026-12-22', amount: '1730.65' });
    // #then
    expect(await stepOf('rent')).toMatchObject({ isDone: true, isTicked: false });
  });

  it('can be taken back, without touching the others', async () => {
    // #given
    const { call, leaseId, steps } = await setUp();
    await call('check_move_in', { leaseId, what: 'alarms', on: '2027-01-03' });
    await call('check_move_in', { leaseId, what: 'deposit', on: '2026-12-22' });
    // #when
    await call('check_move_in', { leaseId, what: 'alarms', on: null });
    // #then
    expect(doneIn(await steps())).toEqual(['deposit']);
  });

  it('remembers the keys for as long as the tenants stay, also after a renewal', async () => {
    // #given
    const { call, leaseId } = await setUp();
    await call('check_move_in', { leaseId, what: 'keys', on: '2027-01-03', note: '2 keys' });
    // #when
    const { id: renewalId } = await call('renew_lease', { leaseId, startsOn: '2028-01-03', endsOn: null });
    const { keys, moveIn } = await call('get_lease', { leaseId: renewalId, today: '2028-06-01' });
    // #then
    expect([keys, moveIn]).toEqual([{ on: '2027-01-03', note: '2 keys' }, []]);
  });

  it('can correct the keys after a renewal', async () => {
    // #given
    const { call, leaseId } = await setUp();
    const { id: renewalId } = await call('renew_lease', { leaseId, startsOn: '2028-01-03', endsOn: null });
    // #when
    await call('check_move_in', { leaseId: renewalId, what: 'keys', on: '2027-01-03', note: '3 keys' });
    // #then
    expect((await call('get_lease', { leaseId: renewalId })).keys).toEqual({
      on: '2027-01-03',
      note: '3 keys',
    });
  });

  it('puts the day of new locks where the lease already has it', async () => {
    // #given
    const { call, leaseId } = await setUp();
    // #when
    await call('check_move_in', { leaseId, what: 'locks', on: '2027-01-02' });
    // #then
    expect(await call('get_lease', { leaseId })).toMatchObject({ rekeyedOn: '2027-01-02' });
  });

  it('counts rent that came before the first day', async () => {
    // #given
    const { call, leaseId, steps } = await setUp();
    // #when
    await call('record_payment', { leaseId, paidOn: '2026-12-22', amount: '1850.00' });
    // #then
    expect(doneIn(await steps())).toEqual(['rent']);
  });

  it('can be undone when an AI did it', async () => {
    // #given
    const { sam, call, leaseId, steps } = await setUp();
    await asAgent(sam)('check_move_in', { leaseId, what: 'alarms', on: '2027-01-03' });
    const { clusterId } = sam;
    const [change] = await call('list_ai_changes', { clusterId });
    // #when
    await call('undo_changes', { clusterId, changeIds: [change.id] });
    // #then
    expect(doneIn(await steps())).toEqual([]);
  });

  it('is not for a renewal, where nobody moves in', async () => {
    // #given
    const { call, leaseId } = await setUp();
    const { id: renewalId } = await call('renew_lease', { leaseId, startsOn: '2028-01-03', endsOn: null });
    // #when
    const attempt = call('check_move_in', { leaseId: renewalId, what: 'alarms', on: '2028-01-03' });
    // #then
    expect(await errorCode(attempt)).toBe('conflict');
  });
});
