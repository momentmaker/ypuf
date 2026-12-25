import { describe, expect, it } from 'vitest';
import { answersFor, PAPERS, writePaper } from '../src/shared/papers/index.ts';
import { type Block, namesIn, PAPER_IDS, type PaperFacts, type PaperId } from '../src/shared/papers/paper.ts';
import { isTexasHoliday, lastDayOfNotice } from '../src/shared/papers/texas-days.ts';
import { speak } from '../src/shared/translate.ts';
import { zh } from '../src/shared/zh.ts';
import { asAgent, asPerson, createUser, errorCode, leaseInput, propertyInput } from './support.ts';

const TODAY = '2026-12-23';
const FACTS: PaperFacts = {
  today: TODAY,
  landlord: 'Rivera Rentals LLC',
  landlordEmail: 'sam@example.com',
  address: '100 Test Creek Dr, Round Rock, TX 78664',
  yearBuilt: 1999,
  unitCount: 1,
  bedrooms: 3,
  bathrooms: 2,
  tenants: [{ name: 'Dana Ruiz', email: 'dana@example.com', phone: null }],
  lease: {
    startsOn: '2026-10-01',
    endsOn: '2027-09-30',
    rent: '1850.00',
    dueDay: 1,
    graceDays: 2,
    deposit: '1850.00',
    unpaidRent: '1850.00',
    unpaidSince: '2026-12-01',
  },
  rooms: [],
};
const BLANK_FACTS: PaperFacts = {
  ...FACTS,
  landlord: '',
  landlordEmail: '',
  address: '',
  yearBuilt: null,
  bedrooms: null,
  bathrooms: null,
  tenants: [],
  lease: null,
};

const wordsOf = (block: Block): string => {
  switch (block.kind) {
    case 'list':
      return block.items.join('\n');
    case 'boxes':
      return block.items.map(({ text }) => text).join('\n');
    case 'facts':
      return block.rows.flat().join('\n');
    case 'table':
      return [block.head, ...block.rows].flat().join('\n');
    case 'room':
      return '';
    case 'signatures':
      return block.people.map(({ name, role }) => `${name} ${role}`).join('\n');
    case 'page':
      return block.title;
    default:
      return block.text;
  }
};

const written = (id: PaperId, answers = {}, facts: Partial<PaperFacts> = {}) =>
  writePaper(id, { ...FACTS, ...facts }, answers).blocks;
const wordsIn = (...from: Parameters<typeof written>) =>
  written(...from)
    .map(wordsOf)
    .join('\n');
const legalIn = (...from: Parameters<typeof written>) =>
  written(...from)
    .filter(({ kind }) => kind === 'legal')
    .map(wordsOf)
    .join('\n');

describe('how Texas counts the days of a notice', () => {
  it.each([
    ['a Monday, to Thursday', '2027-03-08', '2027-03-11'],
    ['a Wednesday, past the weekend', '2027-03-10', '2027-03-15'],
    ['a Tuesday, past Christmas and the weekend after it', '2026-12-22', '2026-12-28'],
    ['a Friday before Labor Day, past the holiday', '2027-09-03', '2027-09-07'],
    ['a Monday before Thanksgiving, past the Friday after it', '2027-11-22', '2027-11-29'],
  ])('starts the day after they get it on %s', (_, receivedOn, last) => {
    expect(lastDayOfNotice(receivedOn, 3)).toBe(last);
  });

  it('knows the holidays of the state and the federal government', () => {
    const holidays = [
      '2027-01-18',
      '2027-02-15',
      '2027-03-02',
      '2027-05-31',
      '2027-07-05',
      '2027-10-11',
      '2027-11-26',
    ];
    const others = ['2027-01-11', '2027-05-24', '2027-07-06', '2027-10-18', '2027-11-19'];
    expect([holidays.filter(isTexasHoliday), others.filter(isTexasHoliday)]).toEqual([holidays, []]);
  });
});

describe('the lease', () => {
  it.each([
    ['what tenants can do when a repair doesn’t happen', /Section 92\.056 .*Section 92\.0561 allows/],
    ['smoke alarms', /must not disconnect or intentionally damage a smoke alarm.*Section 92\.2611/],
    ['rekeying out of the deposit', /cost of rekeying the locks out of the deposit/],
    ['paying for a broken lock', /security device that Tenant.*misused or damaged/],
    ['family violence and the military', /family violence or a military deployment or transfer/],
    ['sexual offenses and stalking', /certain sexual offenses or stalking/],
  ])('makes the words about %s stand out', (_, words) => {
    expect(legalIn('lease')).toMatch(words);
  });

  it('has the flood notice, with nothing ticked until the owner says so', () => {
    expect(wordsIn('lease')).toContain(
      'Landlord (   ) is or (   ) is not aware that the dwelling you are renting is located in a 100-year floodplain.',
    );
  });

  it('ticks what the owner says about floods', () => {
    expect(wordsIn('lease', { flooded: 'yes' })).toContain(
      'Landlord ( X ) is or (   ) is not aware that the dwelling you are renting has flooded',
    );
  });

  it.each([
    [1977, true],
    [1978, false],
    [null, true],
  ])('has the lead paint notice for a home built in %s: %s', (yearBuilt, isThere) => {
    expect(wordsIn('lease', {}, { yearBuilt }).includes('Lead Warning Statement')).toBe(isThere);
  });

  it('never says for the owner what they know about lead', () => {
    const ticked = written('lease', {}, { yearBuilt: 1962 }).flatMap((block) =>
      block.kind === 'boxes' ? block.items.filter(({ isTicked }) => isTicked) : [],
    );
    expect(ticked).toEqual([]);
  });

  it('says so when a late fee goes past what Texas counts as fair', () => {
    const { problems } = PAPERS.lease;
    const found = (lateFee: string, unitCount = 1) =>
      problems?.({ rent: '1000.00', graceDays: '2', lateFee }, { ...FACTS, unitCount }).length;
    expect([found('120.00'), found('120.01'), found('100.00', 5), found('100.01', 5)]).toEqual([0, 1, 0, 1]);
  });

  it('never waits less than two full days for a late fee', () => {
    expect(wordsIn('lease', { graceDays: '0' })).toContain('still unpaid 2 full days after');
  });

  it('has parking rules only when there are some', () => {
    const has = (answers: object) => wordsIn('lease', answers).includes('PARKING RULES');
    expect([has({}), has({ parking: 'One car each.' })]).toEqual([false, true]);
  });
});

describe('the application', () => {
  it('has the words that let an owner keep the fee', () => {
    expect(legalIn('application')).toContain(
      'Signing this acknowledgment indicates that you have had the opportunity to review the landlord’s tenant selection criteria.',
    );
  });

  it('doesn’t ask for what an owner shouldn’t have to guard, or shouldn’t ask', () => {
    const asked = written('application').flatMap((block) =>
      block.kind === 'facts' ? block.rows.map(([label]) => label) : [],
    );
    expect(asked.join('\n')).not.toMatch(/social security|birth|married|citizen|religion|children|race/i);
  });
});

describe('a notice', () => {
  it('about late rent always lets them pay and stay', () => {
    const words = wordsIn('pay_or_vacate', { receivedOn: '2027-03-08' });
    expect(words).toMatch(/by the end of March 11, 2027:\nPay the \$1,850\. Then you can stay\./);
  });

  it('for something else doesn’t', () => {
    expect(wordsIn('vacate', { what: 'Two dogs since May.' })).not.toMatch(/you can stay/);
  });

  it('says so when it gives fewer days than Texas does', () => {
    const found = (days: string) => PAPERS.vacate.problems?.({ days }, FACTS).length;
    expect([found('2'), found('3')]).toEqual([1, 0]);
  });
});

describe('every paper', () => {
  it.each(PAPER_IDS)('%s can be printed empty', (id) => {
    expect(JSON.stringify(writePaper(id, BLANK_FACTS, {}))).not.toMatch(/undefined|null|NaN|Invalid/);
  });

  it.each(PAPER_IDS)('%s takes every answer empty', (id) => {
    const empty = Object.fromEntries(PAPERS[id].questions(FACTS).map((question) => [question.id, '']));
    expect(JSON.stringify(writePaper(id, FACTS, empty))).not.toMatch(/undefined|NaN|Invalid/);
  });

  it.each(PAPER_IDS)('%s is in English on a Chinese page', (id) => {
    speak(zh);
    try {
      expect(JSON.stringify(writePaper(id, FACTS, {}))).not.toMatch(/\p{Script=Han}/u);
    } finally {
      speak(null);
    }
  });

  it('keeps the usual answer when somebody types nonsense', () => {
    const nonsense = {
      rent: 'a lot',
      deposit: '-5',
      startsOn: '2027-02-31',
      dueDay: '-1',
      pets: 'dragon',
      other: 'x',
    };
    expect(answersFor('lease', FACTS, nonsense)).toEqual(answersFor('lease', FACTS, {}));
  });

  it('reads an amount the way people type it', () => {
    expect(answersFor('lease', FACTS, { rent: '$2,400' }).rent).toBe('2400');
  });

  it('splits the names of who signs', () => {
    expect(namesIn('Dana Ruiz, Lee Park and Kim Andrews')).toEqual(['Dana Ruiz', 'Lee Park', 'Kim Andrews']);
  });
});

describe('filling one in', () => {
  const setUp = async (home: Record<string, unknown> = {}) => {
    const sam = await createUser();
    const { clusterId } = sam;
    const call = asPerson(sam);
    const { id: propertyId } = await call('create_property', propertyInput(clusterId, home));
    const agree = () => call('agree_to_papers', { version: '2026-12-25' });
    return { sam, clusterId, propertyId, call, agree };
  };

  it('waits until they read what the papers are', async () => {
    const { call, clusterId, agree } = await setUp();
    const write = () => errorCode(call('write_paper', { clusterId, paper: 'lease' }));
    const before = await write();
    await agree();
    expect([before, await write()]).toEqual(['conflict', 'no error']);
  });

  it('can’t be agreed to by an AI', async () => {
    const { sam } = await setUp();
    expect(await errorCode(asAgent(sam)('agree_to_papers', { version: '2026-12-25' }))).toBe('forbidden');
  });

  it('works for an AI once the person has agreed', async () => {
    const { sam, clusterId, agree } = await setUp();
    await agree();
    const { notice } = await asAgent(sam)('write_paper', { clusterId, paper: 'pets' });
    expect(notice).toContain('not a substitute for the advice of an attorney');
  });

  it('starts with what the lease says, and only counts rent as unpaid', async () => {
    // #given
    const { call, clusterId, propertyId, agree } = await setUp();
    await agree();
    const lease = leaseInput(propertyId, {
      startsOn: '2026-11-01',
      countFrom: '2026-11-01',
      rent: '2000.00',
    });
    const { id: leaseId } = await call('create_lease', lease);
    await call('record_payment', { leaseId, paidOn: '2026-11-01', amount: '2500.00' });
    await call('add_charge', {
      leaseId,
      kind: 'charge',
      on: '2026-12-10',
      amount: '60.00',
      note: 'Lost key',
    });
    // #when
    const { facts } = await call('write_paper', { clusterId, paper: 'pay_or_vacate', leaseId, today: TODAY });
    // #then
    expect(facts).toMatchObject({
      address: '100 Test Creek Dr, Round Rock, TX 78664',
      tenants: [{ name: 'Dana Ruiz' }],
      lease: { rent: '2000.00', unpaidRent: '1500.00', unpaidSince: '2026-12-01' },
    });
  });

  it('names the owner on record as the landlord', async () => {
    // #given
    const { call, clusterId, propertyId, agree } = await setUp();
    await agree();
    const { id: ownerId } = await call('create_owner', {
      clusterId,
      name: 'Rivera Rentals LLC',
      kind: 'llc',
    });
    await call('set_property_owners', { propertyId, owners: [{ ownerId, percent: 100 }] });
    // #when
    const { facts } = await call('write_paper', { clusterId, paper: 'lease', propertyId });
    // #then
    expect(facts.landlord).toBe('Rivera Rentals LLC');
  });

  it('is only for Texas', async () => {
    const { call, clusterId, propertyId, agree } = await setUp({ state: 'CO', zip: '80202' });
    await agree();
    expect(await errorCode(call('write_paper', { clusterId, paper: 'lease', propertyId }))).toBe(
      'invalid_input',
    );
  });

  it('can’t look into somebody else’s lease', async () => {
    // #given
    const [mine, theirs] = [await setUp(), await setUp()];
    await mine.agree();
    const { id: leaseId } = await theirs.call('create_lease', leaseInput(theirs.propertyId));
    // #when
    const attempt = mine.call('write_paper', { clusterId: mine.clusterId, paper: 'lease', leaseId });
    // #then
    expect(await errorCode(attempt)).toBe('not_found');
  });
});
