import { describe, expect, it } from 'vitest';
import { LINE_TO_FILL, placeInList, placeOf, questionsBehind } from '../src/shared/papers/blanks.ts';
import {
  answersFor,
  answersForAll,
  PAPERS,
  problemsWith,
  questionsFor,
  writePaper,
} from '../src/shared/papers/index.ts';
import { type Block, namesIn, PAPER_IDS, type PaperFacts, type PaperId } from '../src/shared/papers/paper.ts';
import { isTexasHoliday, lastDayOfNotice } from '../src/shared/papers/texas-days.ts';
import { signersOf } from '../src/shared/signing.ts';
import { speak } from '../src/shared/translate.ts';
import { zh } from '../src/shared/zh.ts';
import { asAgent, asPerson, createUser, errorCode, leaseInput, propertyInput } from './support.ts';

const TODAY = '2026-12-23';
const FACTS: PaperFacts = {
  today: TODAY,
  landlords: ['Rivera Rentals LLC'],
  owners: ['Rivera Rentals LLC'],
  landlordEmail: 'sam@example.com',
  address: '100 Test Creek Dr, Round Rock, TX 78664',
  yearBuilt: 1999,
  unitCount: 1,
  isSmallBuilding: true,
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
  saved: {},
  appliances: [],
  rooms: [],
};
const BLANK_FACTS: PaperFacts = {
  ...FACTS,
  landlords: [],
  owners: [],
  landlordEmail: '',
  address: '',
  isSmallBuilding: null,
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
    case 'photos':
      return block.photos.map(({ words }) => words).join('\n');
    case 'sides':
      return block.sides.map(({ title, text }) => `${title} ${text}`).join('\n');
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
    ['a Tuesday, past a Juneteenth that offices keep on a Friday', '2027-06-15', '2027-06-21'],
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

  it.each([
    ['in a small building', true, '120.00', '120.01'],
    ['in a big one', false, '100.00', '100.01'],
    ['when nobody knows how big it is', null, '100.00', '100.01'],
  ])('says so when a late fee goes past what Texas counts as fair %s', (_, isSmallBuilding, fair, unfair) => {
    const found = (lateFee: string) =>
      problemsWith('lease', { ...FACTS, isSmallBuilding }, { rent: '1000', lateFee }).length;
    expect([found(fair), found(unfair)]).toEqual([0, 1]);
  });

  it('says so when both sides pay for the same thing', () => {
    const answers = { tenantPays: 'gas, water', landlordPays: 'Water and lawn care' };
    expect(problemsWith('lease', FACTS, answers)).toEqual([
      'You and the tenants both pay for water. Take it out of one of the two.',
    ]);
  });

  it('says so when it ends before it starts', () => {
    expect(problemsWith('lease', FACTS, { startsOn: '2027-01-01', endsOn: '2026-12-31' })).toEqual([
      'The last day has to come after the first.',
    ]);
  });

  it('doesn’t take cash and refuse it at the same time', () => {
    const says = (cash: string) => {
      const words = wordsIn('lease', { cash });
      return [/doesn’t pay in cash/.test(words), /gives a receipt/.test(words)];
    };
    expect([says('no'), says('yes')]).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it('asks for cash to be answered in one place', () => {
    expect(problemsWith('lease', FACTS, { payHow: 'check, no cash' }).length).toBe(1);
  });

  it('has an address for notices for everyone who signs', () => {
    const answers = { tenants: 'Dana Ruiz, Kim Andrews', tenantEmails: '\nkim@example.com' };
    const rows = written('lease', answers).flatMap((block) =>
      block.kind === 'facts' ? block.rows.filter(([label]) => /^(Dana|Kim)/.test(label)) : [],
    );
    expect(rows).toEqual([
      ['Dana Ruiz’s email', ''],
      ['Kim Andrews’s email', 'kim@example.com'],
    ]);
  });

  it('keeps each email beside its own tenant when the names change', () => {
    const tenants = [
      { name: 'Dana Ruiz', email: 'dana@example.com', phone: null },
      { name: 'Lee Park', email: 'lee@example.com', phone: null },
    ];
    const rows = written('lease', { tenants: 'Kim Andrews, Lee Park' }, { tenants }).flatMap((block) =>
      block.kind === 'facts' ? block.rows.filter(([label]) => /^(Dana|Lee|Kim)/.test(label)) : [],
    );
    expect(rows).toEqual([
      ['Kim Andrews’s email', ''],
      ['Lee Park’s email', 'lee@example.com'],
    ]);
  });

  it('doesn’t say who owns the home when nobody is on record', () => {
    const rows = written('lease', {}, { owners: [] }).flatMap((block) =>
      block.kind === 'facts' ? block.rows : [],
    );
    expect(rows).toContainEqual(['Owner on the deed', '']);
  });

  it('never gives the deposit more time than the law does', () => {
    expect(wordsIn('lease')).toContain('no later than 30 days after Tenant has moved out');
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

  it.each(['', '30 days'])('never fills in a deadline of its own for “%s” days', (days) => {
    expect(wordsIn('vacate', { receivedOn: '2027-01-04', days })).toContain('by the end of ______________.');
  });

  it('gives as many days as the owner types', () => {
    expect(wordsIn('vacate', { receivedOn: '2027-01-04', days: '120' })).toContain(
      'by the end of May 4, 2027',
    );
  });

  it('says so when it gives fewer days than Texas does', () => {
    const found = (days: string) => problemsWith('vacate', FACTS, { days }).length;
    expect([found('0'), found('2'), found('3')]).toEqual([1, 1, 0]);
  });
});

describe('a renewal', () => {
  it.each([
    ['2027-09-30', '2027-09-01'],
    ['2027-01-10', ''],
  ])('of a lease that ends %s never asks for signatures by a day that is gone', (endsOn, signBy) => {
    const lease = FACTS.lease && { ...FACTS.lease, endsOn };
    expect(answersFor('renewal', { ...FACTS, lease }, {}).signBy).toBe(signBy);
  });
});

describe('the flood notice of a renewal', () => {
  it.each([
    ['is left out, because they signed one with the lease', {}, false],
    ['can be added', { flood: 'yes' }, true],
  ])('%s', (_, answers, isThere) => {
    expect(wordsIn('renewal', answers).includes('100-year floodplain')).toBe(isThere);
  });

  it('says what the owner knows once it’s added', () => {
    expect(wordsIn('renewal', { flood: 'yes', floodplain: 'no' })).toContain('( X ) is not aware');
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

  it.each([
    ['rent', '2,400/mo'],
    ['rent', '1850000000'],
    ['deposit', '-5'],
    ['startsOn', '2027-02-31'],
    ['dueDay', 'first'],
    ['dueDay', '45'],
    ['dueDay', '0'],
  ])('leaves a line instead of an old answer, and says so, when it can’t read %s: %s', (question, typed) => {
    const answers = { [question]: typed };
    expect([
      answersFor('lease', FACTS, answers)[question],
      problemsWith('lease', FACTS, answers).length,
    ]).toEqual(['', 1]);
  });

  it('reads an amount the way people type it', () => {
    expect(answersFor('lease', FACTS, { rent: '$2,400' }).rent).toBe('2400');
  });

  it.each([
    'Dana Ruiz, Lee Park and Kim Andrews',
    'Dana Ruiz, Lee Park, and Kim Andrews',
    'Dana Ruiz & Lee Park, & Kim Andrews',
  ])('splits the names of who signs in %s', (typed) => {
    expect(namesIn(typed)).toEqual(['Dana Ruiz', 'Lee Park', 'Kim Andrews']);
  });

  it('gives each landlord a line to sign, and leaves company names whole', () => {
    const landlords = ['Oak and Elm Homes, LLC', 'Ana Rivera'];
    const signed = written('pets', {}, { landlords }).find(({ kind }) => kind === 'signatures');
    expect(signed).toMatchObject({
      people: [
        { name: 'Dana Ruiz', role: 'Tenant' },
        { name: 'Oak and Elm Homes, LLC', role: 'Landlord' },
        { name: 'Ana Rivera', role: 'Landlord' },
      ],
    });
  });

  it.each(PAPER_IDS)('%s has nothing in an empty form that nobody said', (id) => {
    const isCriteria = (question: string) =>
      ['income', 'rentalHistory', 'credit', 'criminal'].includes(question);
    const started = PAPERS[id]
      .questions(BLANK_FACTS)
      .filter(
        ({ id: question, usual }) =>
          usual !== '' && !['term', 'flood'].includes(question) && !isCriteria(question),
      );
    expect(started.map((question) => question.id)).toEqual([]);
  });

  it('has a box to tick for a choice that nobody made', () => {
    const boxes = written('lease', { pets: '' }).flatMap((block) =>
      block.kind === 'boxes' ? block.items : [],
    );
    expect(boxes.map(({ text, isTicked }) => [text.slice(0, 8), isTicked])).toEqual([
      ['No pets,', false],
      ['Only the', false],
    ]);
  });

  it('puts the pet agreement into the lease, so that everyone signs once', () => {
    // #given
    const answers = {
      pets: 'agreement',
      petList: 'Milo, a cat',
      petDeposit: '300',
      petFee: '0',
      petRent: '25',
    };

    // #when
    const lease = writePaper('lease', FACTS, answers);

    // #then
    expect([
      wordsIn('lease', answers).match(/^Pet agreement$|Milo, a cat|\$300 more deposit|\$25 more rent/gm),
      signersOf(lease).map(({ name }) => name),
    ]).toEqual([
      ['Pet agreement', 'Milo, a cat', '$300 more deposit', '$25 more rent'],
      ['Dana Ruiz', 'Rivera Rentals LLC'],
    ]);
  });

  it('asks about the pets in a lease only when there are some', () => {
    const asked = (pets: string) =>
      questionsFor('lease', FACTS, { pets })
        .map(({ id }) => id)
        .filter((id) => id.startsWith('pet'));
    expect([asked('none'), asked('agreement')]).toEqual([
      ['pets'],
      ['pets', 'petList', 'petDeposit', 'petFee', 'petRent'],
    ]);
  });

  it('never says that there is none when somebody only left it empty', () => {
    const empty = (id: PaperId) =>
      wordsIn(id, Object.fromEntries(PAPERS[id].questions(FACTS).map((question) => [question.id, ''])));
    const words = PAPER_IDS.map(empty).join('\n');
    expect(words).not.toMatch(/There is no (deposit|late fee|limit)|Nothing extra|^None$/m);
  });

  it('says that there is none for a 0', () => {
    const words = wordsIn('lease', { deposit: '0', lateFee: '0', dailyFee: '0' });
    expect(words).toMatch(/There is no late fee\.[\s\S]*There is no deposit\./);
  });
});

describe('the usual answers', () => {
  it('are what the next paper starts with', () => {
    const saved = { smoking: 'outside', payHow: 'bank transfer' };
    expect(wordsIn('lease', {}, { saved })).toMatch(/pays by bank transfer[\s\S]*Outside is fine/);
  });

  it('give way to what somebody types', () => {
    const saved = { payHow: 'bank transfer' };
    expect(wordsIn('lease', { payHow: 'check' }, { saved })).toContain('Tenant pays by check');
  });

  it('are never about one tenant or one rental', () => {
    const typed = {
      tenants: 'Kim Andrews',
      rent: '900',
      startsOn: '2027-01-01',
      special: 'A desk',
      payHow: 'check',
    };
    const kept = Object.keys(answersForAll('lease', FACTS, typed));
    expect([
      kept.includes('payHow'),
      kept.filter((id) => ['tenants', 'rent', 'startsOn', 'special'].includes(id)),
    ]).toEqual([true, []]);
  });

  it('are only what somebody answered, and not what ypuf started with', () => {
    expect(answersForAll('lease', FACTS, { payHow: 'check' })).toEqual({ payHow: 'check' });
  });

  it('keep what was saved before, and what somebody emptied on purpose', () => {
    const facts = { ...FACTS, saved: { payHow: 'check', cash: 'no' } };
    expect(answersForAll('lease', facts, { cash: '' })).toEqual({ payHow: 'check', cash: '' });
  });

  it('give way to what the lease on record says', () => {
    const saved = { graceDays: '9' };
    expect([
      answersFor('lease', { ...FACTS, saved }, {}).graceDays,
      answersFor('lease', { ...FACTS, lease: null, saved }, {}).graceDays,
    ]).toEqual(['2', '9']);
  });

  it('don’t get in when something else is saved under their name', () => {
    expect(answersFor('lease', { ...FACTS, saved: { rent: '1.00' } }, {}).rent).toBe('1850.00');
  });
});

describe('where an answer goes on the paper', () => {
  const linesOf = (id: PaperId, typed = {}) => {
    const behind = questionsBehind(id, BLANK_FACTS, typed);
    return writePaper(id, BLANK_FACTS, typed).blocks.flatMap((block, i) =>
      (block.kind === 'text' ? [block.text] : block.kind === 'list' ? block.items : []).flatMap((text, at) =>
        [...text.matchAll(LINE_TO_FILL)].map(({ index }) =>
          behind.get(placeOf(i, block.kind === 'list' ? placeInList(at, index) : index)),
        ),
      ),
    );
  };

  it('is known for every empty line in a lease', () => {
    const lines = linesOf('lease', { leadReports: 'yes' });
    expect([lines.includes(undefined), lines]).toEqual([
      false,
      expect.arrayContaining(['payHow', 'payTo', 'rent']),
    ]);
  });

  it('is known for every amount in a pet agreement', () => {
    const lines = linesOf('pets');
    expect([lines.includes(undefined), lines]).toEqual([
      false,
      expect.arrayContaining(['petDeposit', 'petFee', 'petRent']),
    ]);
  });

  it('is known for every amount of a pet agreement inside a lease', () => {
    const lines = linesOf('lease', { pets: 'agreement' });
    expect([lines.includes(undefined), lines]).toEqual([
      false,
      expect.arrayContaining(['petDeposit', 'petFee', 'petRent']),
    ]);
  });

  it('is known for a flood notice that nobody answered', () => {
    expect(linesOf('lease')).toEqual(expect.arrayContaining(['floodplain', 'flooded']));
  });

  it('is known for a deadline, which needs two answers', () => {
    expect(linesOf('vacate')).toEqual(['receivedOn']);
  });

  it('is known for a row and for boxes', () => {
    const behind = questionsBehind('lease', BLANK_FACTS, {});
    expect([...new Set(behind.values())]).toEqual(
      expect.arrayContaining(['comesWith', 'others', 'smoking', 'pets']),
    );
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

  it('starts with what was saved for everybody in the cluster', async () => {
    // #given
    const { call, clusterId, agree } = await setUp();
    await agree();
    await call('save_usual_answers', {
      clusterId,
      paper: 'lease',
      answers: { payHow: 'check', rent: '900' },
    });
    // #when
    const { facts, questions } = await call('write_paper', { clusterId, paper: 'lease' });
    // #then
    const payHow = questions.find(({ id }: { id: string }) => id === 'payHow');
    expect([facts.saved, payHow.usual]).toEqual([{ payHow: 'check' }, 'check']);
  });

  it('forgets them when nothing is sent', async () => {
    // #given
    const { call, clusterId, agree } = await setUp();
    await agree();
    await call('save_usual_answers', { clusterId, paper: 'application', answers: { credit: 'Fine' } });
    // #when
    await call('save_usual_answers', { clusterId, paper: 'application', answers: {} });
    // #then
    expect((await call('write_paper', { clusterId, paper: 'application' })).facts.saved).toEqual({});
  });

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

  it('counts what they paid for the rent first, so that a fee never looks like unpaid rent', async () => {
    // #given
    const { call, clusterId, propertyId, agree } = await setUp();
    await agree();
    const lease = leaseInput(propertyId, {
      startsOn: '2026-12-01',
      countFrom: '2026-12-01',
      rent: '2000.00',
    });
    const { id: leaseId } = await call('create_lease', lease);
    await call('add_charge', {
      leaseId,
      kind: 'charge',
      on: '2026-12-01',
      amount: '100.00',
      note: 'Lost key',
    });
    await call('record_payment', { leaseId, paidOn: '2026-12-10', amount: '2000.00' });
    // #when
    const { facts } = await call('write_paper', { clusterId, paper: 'pay_or_vacate', leaseId, today: TODAY });
    // #then
    expect(facts.lease).toMatchObject({ unpaidRent: '0.00', unpaidSince: null });
  });

  it('doesn’t call rent late on the day it’s due', async () => {
    // #given
    const { call, clusterId, propertyId, agree } = await setUp();
    await agree();
    const lease = leaseInput(propertyId, { startsOn: '2026-12-01', countFrom: '2026-12-01' });
    const { id: leaseId } = await call('create_lease', lease);
    // #when
    const about = { leaseId, today: '2026-12-01' };
    const { facts } = await call('write_paper', { clusterId, paper: 'pay_or_vacate', ...about });
    // #then
    expect(facts.lease.unpaidRent).toBe('0.00');
  });

  it('says what comes with it from the house book, and nothing when it’s empty', async () => {
    // #given
    const { call, clusterId, propertyId, agree } = await setUp();
    await agree();
    const comesWith = async () => {
      const { questions } = await call('write_paper', { clusterId, paper: 'lease', propertyId });
      return questions.find(({ id }: { id: string }) => id === 'comesWith').usual;
    };
    const before = await comesWith();
    // #when
    for (const kind of ['dishwasher', 'furnace', 'refrigerator']) {
      await call('create_equipment', { propertyId, kind });
    }
    // #then
    expect([before, await comesWith()]).toEqual(['', 'refrigerator, dishwasher']);
  });

  it('is about one unit when they pick one', async () => {
    // #given
    const { call, clusterId, propertyId, agree } = await setUp();
    await agree();
    const { units } = await call('set_units', {
      propertyId,
      units: [{ name: 'A' }, { name: 'B', bedrooms: 2 }],
    });
    // #when
    const about = { propertyId, unitId: units[1].id };
    const { facts } = await call('write_paper', { clusterId, paper: 'lease', ...about });
    // #then
    expect(facts).toMatchObject({
      address: '100 Test Creek Dr, Unit B, Round Rock, TX 78664',
      bedrooms: 2,
      unitCount: 2,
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
    expect([facts.landlords, facts.owners]).toEqual([['Rivera Rentals LLC'], ['Rivera Rentals LLC']]);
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
