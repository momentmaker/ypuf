import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { checkTaxes } from '../../src/server/taxes/checks.ts';
import {
  asPerson,
  type Caller,
  createUser,
  errorCode,
  errorMessage,
  NOW,
  propertyInput,
} from '../support.ts';
import { CREEK_HOUSE, CREEK_STREET, neighborsAt, seedCounty } from './homes.ts';

const IN_SEASON = '2026-05-01';

beforeEach(() => seedCounty());

async function withProperty(overrides: Record<string, unknown> = {}) {
  const sam = await createUser();
  const call = asPerson(sam);
  const property = await call('create_property', propertyInput(sam.clusterId, overrides));
  return { sam, call, clusterId: sam.clusterId, propertyId: property.id as string };
}

const caseOf = (call: Caller, propertyId: string, today = IN_SEASON) =>
  call('get_tax_case', { propertyId, today });

describe('where a rental stands', () => {
  it('finds it in the county records by its address', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    // #when
    const taxes = await caseOf(call, propertyId);
    // #then
    expect(taxes).toMatchObject({ match: 'matched', case: { home: { account: 'R900000' } } });
  });

  it('says what similar homes are valued at, and shows every one of them', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    // #when
    const { case: taxCase } = await caseOf(call, propertyId);
    // #then
    expect({ ...taxCase, comparables: taxCase.comparables.length }).toMatchObject({
      verdict: 'protest',
      opinion: 360_000,
      gapPercent: 10,
      comparables: 5,
      savings: { ifTheyAgree: 800, usually: 696 },
    });
  });

  it('lists every rental of the cluster without the long part', async () => {
    // #given
    const { call, clusterId, propertyId } = await withProperty();
    // #when
    const { properties } = await call('list_tax_cases', { clusterId, today: IN_SEASON });
    // #then
    expect([properties.length, properties[0].propertyId, 'comparables' in properties[0].case]).toEqual([
      1,
      propertyId,
      false,
    ]);
  });

  it('knows the season is open, and until when', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    // #when
    const { season } = await caseOf(call, propertyId);
    // #then
    expect(season).toEqual({ taxYear: 2026, deadline: '2026-05-15', isOpen: true });
  });

  it('says when the next one starts once it is over', async () => {
    // #given
    const { call, clusterId } = await withProperty();
    // #when
    const { nextSeason, properties } = await call('list_tax_cases', { clusterId, today: '2026-12-24' });
    // #then
    expect([properties[0].season.isOpen, nextSeason.deadline]).toEqual([false, '2027-05-17']);
  });

  it('points out a homestead exemption, which a rental should not have', async () => {
    // #given
    await seedCounty({ homesteads: ['R900000'] });
    const { call, propertyId } = await withProperty();
    // #then
    expect(await caseOf(call, propertyId)).toMatchObject({ hasHomestead: true });
  });

  it('says so when it is in another state', async () => {
    // #given
    const { call, propertyId } = await withProperty({ state: 'OK' });
    // #then
    expect(await caseOf(call, propertyId)).toMatchObject({ match: 'not_covered', case: null });
  });

  it('says so when this install has no county data', async () => {
    // #given
    const { sam, propertyId } = await withProperty();
    const call = asPerson(sam, { tools: { counties: null } });
    // #then
    expect(await caseOf(call, propertyId)).toMatchObject({ match: 'no_data', case: null, season: null });
  });
});

describe('choosing the home in the county records', () => {
  it('offers the ones it could be', async () => {
    // #given
    const halves = ['A', 'B'].map((unit) => ({
      ...CREEK_HOUSE,
      account: `R90000${unit}`,
      address: `100 TEST CREEK DR # ${unit}`,
    }));
    await seedCounty({ homes: halves });
    const { call, propertyId } = await withProperty();
    // #when
    const { match, choices } = await caseOf(call, propertyId);
    // #then
    expect([match, choices.map((home: { account: string }) => home.account)]).toEqual([
      'choose',
      ['R90000A', 'R90000B'],
    ]);
  });

  it('goes with what the owner chose', async () => {
    // #given
    const { call, propertyId } = await withProperty({ street: '9 Elsewhere Rd' });
    // #when
    await call('link_county_record', { propertyId, record: { county: 'williamson', account: 'r900000' } });
    // #then
    expect(await caseOf(call, propertyId)).toMatchObject({
      match: 'chosen',
      case: { home: { account: 'R900000' } },
    });
  });

  it('can go back to the address', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    await call('link_county_record', { propertyId, record: { county: 'williamson', account: 'R900003' } });
    // #when
    await call('link_county_record', { propertyId, record: null });
    // #then
    expect(await caseOf(call, propertyId)).toMatchObject({
      match: 'matched',
      case: { home: { account: 'R900000' } },
    });
  });

  it('refuses an account the county does not have', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    // #when
    const attempt = call('link_county_record', {
      propertyId,
      record: { county: 'travis', account: 'R900000' },
    });
    // #then
    expect(await errorCode(attempt)).toBe('not_found');
  });

  it.each([
    ['another way to write the street', { street: '100 Test Creek Drive', zip: '78664' }],
    ['a street that is spelled a little wrong', { street: '100 Tset Creek Dr' }],
    ['the account number', { account: 'r900000' }],
  ])('finds a home by %s', async (_what, search) => {
    // #given
    const { call, propertyId } = await withProperty();
    // #when
    const homes = await call('find_county_record', { propertyId, ...search });
    // #then
    expect(homes.map((home: { account: string }) => home.account)).toEqual(['R900000']);
  });
});

describe('the tax rate', () => {
  it('is a usual one until the owner knows better', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    // #then
    expect(await caseOf(call, propertyId)).toMatchObject({ taxRate: 2, isUsualTaxRate: true });
  });

  it("changes the savings once it is the owner's own", async () => {
    // #given
    const { call, propertyId } = await withProperty();
    // #when
    await call('set_tax_rate', { propertyId, taxRate: 1.5 });
    // #then
    expect(await caseOf(call, propertyId)).toMatchObject({
      isUsualTaxRate: false,
      case: { savings: { ifTheyAgree: 600 } },
    });
  });

  it('stays when the owner chooses another home', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    await call('set_tax_rate', { propertyId, taxRate: 1.5 });
    // #when
    await call('link_county_record', { propertyId, record: { county: 'williamson', account: 'R900003' } });
    // #then
    expect(await caseOf(call, propertyId)).toMatchObject({ taxRate: 1.5, match: 'chosen' });
  });
});

describe('a protest', () => {
  it('starts for the year whose deadline is next', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    // #when
    const { taxYear } = await call('start_protest', { propertyId });
    // #then
    expect(taxYear).toBe(2027);
  });

  it('happens once a year for each property', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    await call('start_protest', { propertyId });
    // #then
    expect(await errorCode(call('start_protest', { propertyId }))).toBe('conflict');
  });

  it('gets a later deadline from a late notice', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    // #when
    await call('start_protest', { propertyId, taxYear: 2026, noticeDate: '2026-05-04' });
    // #then
    expect(await caseOf(call, propertyId)).toMatchObject({ season: { deadline: '2026-06-03' } });
  });

  it("goes by the value on the owner's notice", async () => {
    // #given
    const { call, propertyId } = await withProperty();
    // #when
    await call('start_protest', { propertyId, taxYear: 2026, noticeValue: '450000' });
    // #then
    expect(await caseOf(call, propertyId)).toMatchObject({
      case: { gapPercent: 20, savings: { ifTheyAgree: 1800 } },
    });
  });

  it('keeps track of how it went', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    const { id: protestId } = await call('start_protest', { propertyId, taxYear: 2026 });
    // #when
    await call('update_protest', { protestId, status: 'filed', filedOn: '2026-05-02' });
    await call('update_protest', { protestId, status: 'hearing', hearingAt: '2026-06-15T09:30' });
    await call('update_protest', { protestId, status: 'decided', resultValue: '371000.00' });
    // #then
    const { protests } = await caseOf(call, propertyId);
    expect(protests).toMatchObject([
      {
        taxYear: 2026,
        status: 'decided',
        filedOn: '2026-05-02',
        hearingAt: '2026-06-15T09:30',
        resultValue: '371000.00',
      },
    ]);
  });

  it('shows in the activity in plain words', async () => {
    // #given
    const { call, clusterId, propertyId } = await withProperty();
    const { id: protestId } = await call('start_protest', { propertyId });
    // #when
    await call('update_protest', { protestId, status: 'filed' });
    // #then
    const [entry] = await call('list_activity', { clusterId });
    expect(entry.summary).toBe('Mark as filed the 2027 tax protest for 100 Test Creek Dr');
  });

  it.each(['2026-02-30T09:30', '2026-06-15', '2026-06-15T25:00', '2026-06-15T09:30Z', '2026-06-15T09:30:00'])(
    'refuses %s for a hearing',
    async (hearingAt) => {
      // #given
      const { call, propertyId } = await withProperty();
      const { id: protestId } = await call('start_protest', { propertyId });
      // #then
      expect(await errorCode(call('update_protest', { protestId, hearingAt }))).toBe('invalid_input');
    },
  );
});

describe('the packet', () => {
  it("has the property's owners and asks for what similar homes say", async () => {
    // #given
    const { call, clusterId, propertyId } = await withProperty();
    const owner = await call('create_owner', { clusterId, name: 'Made Up Homes LLC', kind: 'llc' });
    await call('set_property_owners', { propertyId, owners: [{ ownerId: owner.id, percent: 100 }] });
    // #when
    const packet = await call('get_protest_packet', { propertyId, today: IN_SEASON });
    // #then
    expect(packet).toMatchObject({ owners: ['Made Up Homes LLC'], asking: 360_000, isPractice: false });
  });

  it('asks for the value the owner decided on', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    await call('start_protest', { propertyId, taxYear: 2026, opinionValue: '355000' });
    // #when
    const { text } = await call('get_protest_packet', { propertyId, today: IN_SEASON });
    // #then
    expect(text).toContain('is $360,000. I ask for $355,000.');
  });

  it('is only for practice after the deadline', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    // #when
    const packet = await call('get_protest_packet', { propertyId, today: '2026-06-01' });
    // #then
    expect(packet.isPractice).toBe(true);
  });

  it('is not made when there is nothing to protest', async () => {
    // #given
    await seedCounty({ homes: [CREEK_HOUSE, ...neighborsAt([160, 160, 160, 160, 160], {}, CREEK_HOUSE)] });
    const { call, propertyId } = await withProperty();
    // #when
    const message = await errorMessage(call('get_protest_packet', { propertyId, today: IN_SEASON }));
    // #then
    expect(message).toBe(
      "Similar homes are valued the same or higher, so there's nothing to put in a packet.",
    );
  });
});

describe('the home screen', () => {
  const needsOf = async (call: Caller, today: string) => (await call('get_home', { today })).homes[0].needs;

  it('says when a protest is worth filing and the deadline is near', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    await checkTaxes(env.DB, env.COUNTIES ?? null, NOW);
    // #then
    expect(await needsOf(call, IN_SEASON)).toMatchObject([
      {
        kind: 'protest',
        recordId: propertyId,
        title: 'Your county value looks high',
        amount: '696.00',
        due: '2026-05-15',
      },
    ]);
  });

  it.each([
    ['long before the deadline', '2026-02-01'],
    ['after it', '2026-05-16'],
  ])('says nothing %s', async (_when, today) => {
    // #given
    const { call } = await withProperty();
    await checkTaxes(env.DB, env.COUNTIES ?? null, NOW);
    // #then
    expect(await needsOf(call, today)).toEqual([]);
  });

  it('says nothing when the county value is fair', async () => {
    // #given
    await seedCounty({ homes: [CREEK_HOUSE, ...neighborsAt([160, 160, 160, 160, 160], {}, CREEK_HOUSE)] });
    const { call } = await withProperty();
    await checkTaxes(env.DB, env.COUNTIES ?? null, NOW);
    // #then
    expect(await needsOf(call, IN_SEASON)).toEqual([]);
  });

  it('knows what the tax page knows, right after it was opened', async () => {
    // #given
    const { call, clusterId } = await withProperty();
    // #when
    await call('list_tax_cases', { clusterId, today: IN_SEASON });
    // #then
    expect(await needsOf(call, IN_SEASON)).toHaveLength(1);
  });

  it('reminds the owner to send a packet, and stops once they did', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    const { id: protestId } = await call('start_protest', { propertyId, taxYear: 2026 });
    const before = await needsOf(call, IN_SEASON);
    // #when
    await call('update_protest', { protestId, status: 'filed' });
    // #then
    expect([before[0].title, await needsOf(call, IN_SEASON)]).toEqual(['Send your tax protest', []]);
  });

  it('brings up the hearing', async () => {
    // #given
    const { call, propertyId } = await withProperty();
    const { id: protestId } = await call('start_protest', { propertyId, taxYear: 2026 });
    // #when
    await call('update_protest', { protestId, status: 'hearing', hearingAt: '2026-06-15T09:30' });
    // #then
    expect(await needsOf(call, '2026-06-01')).toMatchObject([
      { kind: 'hearing', title: 'Tax protest hearing', due: '2026-06-15' },
    ]);
  });
});

describe('the hourly check', () => {
  const checkedAt = async (propertyId: string) =>
    env.DB.prepare('SELECT checked_at FROM tax_checks WHERE property_id = ?')
      .bind(propertyId)
      .first('checked_at');
  const later = new Date(NOW.getTime() + 60 * 60 * 1000);

  it('leaves properties alone when nothing changed', async () => {
    // #given
    const { propertyId } = await withProperty();
    await checkTaxes(env.DB, env.COUNTIES ?? null, NOW);
    // #when
    await checkTaxes(env.DB, env.COUNTIES ?? null, later);
    // #then
    expect(await checkedAt(propertyId)).toBe(NOW.toISOString());
  });

  it('looks again when the county has new values', async () => {
    // #given
    const { propertyId } = await withProperty();
    await checkTaxes(env.DB, env.COUNTIES ?? null, NOW);
    // #when
    await seedCounty({ homes: CREEK_STREET, loadedAt: later });
    await checkTaxes(env.DB, env.COUNTIES ?? null, later);
    // #then
    expect(await checkedAt(propertyId)).toBe(later.toISOString());
  });

  it('looks again when the property changed', async () => {
    // #given
    const { sam, propertyId } = await withProperty();
    await checkTaxes(env.DB, env.COUNTIES ?? null, NOW);
    // #when
    await asPerson(sam, { now: later })('update_property', { propertyId, street: '9 Elsewhere Rd' });
    await checkTaxes(env.DB, env.COUNTIES ?? null, later);
    // #then
    expect(await checkedAt(propertyId)).toBe(later.toISOString());
  });
});
