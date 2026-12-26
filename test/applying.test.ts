import { env } from 'cloudflare:workers';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  finishPart,
  forgetOldApplications,
  readMyApplication,
  readSign,
  readSignPhoto,
  takeBackApplication,
} from '../src/server/applying.ts';
import { exportEverything } from '../src/server/export.ts';
import type { Application } from '../src/shared/applying.ts';
import { answerBy, isTooLate, noLetter, SMARTMOVE, timesTheRent, yesLetter } from '../src/shared/applying.ts';
import type { Home } from '../src/shared/home.ts';
import { ACKNOWLEDGMENT } from '../src/shared/papers/before.ts';
import { PAPER_TERMS_VERSION } from '../src/shared/papers/index.ts';
import { apply, newLink, openForAll, PHONE, part, RULES, strangerAt } from './applicants.ts';
import { browser } from './browser.ts';
import { JPEG } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  contextFor,
  createUser,
  errorCode,
  errorMessage,
  leaseInput,
  NOW,
  propertyInput,
  sendFile,
  sentEmails,
} from './support.ts';

const AD = {
  headline: 'Sunny three-bedroom by the creek',
  description: 'Fresh paint and a fenced yard.',
  rent: '1850.00',
  deposit: '1850.00',
  availableOn: '2027-01-15',
  contact: 'Text 512-555-0100',
};

const later = (hours: number) => new Date(NOW.getTime() + hours * 60 * 60 * 1000);

async function setUp(property: Record<string, unknown> = {}) {
  const sam = await createUser();
  const call = asPerson(sam);
  const { clusterId } = sam;
  const { id: propertyId } = await call('create_property', propertyInput(clusterId, property));
  const { id: listingId } = await call('create_listing', { propertyId, ...AD });
  const open = () => openForAll(call, clusterId, listingId);
  const list = () => call('list_applications', { clusterId });
  const read = (applicationId: string) => call('get_application', { applicationId });
  return { sam, call, clusterId, propertyId: propertyId as string, listingId, open, list, read };
}

/** An ad on the sign, and a couple who want it. Lee hasn't done his part yet. */
async function setUpCouple() {
  const place = await setUp();
  const code = await place.open();
  const token = newLink();
  const mine = await apply(code, place.listingId, 'Dana Ruiz', { token, others: ['Lee Park'] });
  const leesToken = mine.others[0]?.link?.split('/').at(-1) ?? '';
  const leesOwn = newLink();
  const finish = (now = NOW) =>
    finishPart(strangerAt(now), leesToken, { token: leesOwn, me: part('Lee Park') }, PHONE);
  return { ...place, code, token, leesToken, leesOwn, finish };
}

const lastEmailTo = (to: string) => sentEmails.findLast((email) => email.to === to);

describe('the sign in the yard', () => {
  it('shows the ad, the rules, and nothing about who owns the home', async () => {
    // #given
    const { sam, open } = await setUp();
    // #when
    const sign = await readSign(strangerAt(), await open());
    // #then
    expect(sign).toMatchObject({
      state: 'TX',
      zip: '78664',
      ads: [{ ...AD, isGuess: false, rules: { ...RULES, landlord: sam.name } }],
    });
    expect(JSON.stringify(sign)).not.toContain(sam.email);
  });

  it('works however somebody types the code', async () => {
    const { open } = await setUp();
    const code = await open();
    expect((await readSign(strangerAt(), code.toUpperCase())).ads).toHaveLength(1);
  });

  it('says the same about a home that isn’t for rent as about a code that never was', async () => {
    // #given
    const { call, listingId, open } = await setUp();
    const code = await open();
    // #when
    await call('take_applications', { listingId, isOn: false });
    // #then
    const messages = await Promise.all(
      [code, 'bcdfghj'].map((one) => errorMessage(readSign(strangerAt(), one))),
    );
    expect(messages).toEqual(['This home isn’t for rent right now.', 'This home isn’t for rent right now.']);
  });

  it('keeps its code for good', async () => {
    // #given
    const { call, propertyId, listingId, open } = await setUp();
    const code = await open();
    await call('update_listing', { listingId, status: 'closed' });
    // #when
    const { id: nextAd } = await call('create_listing', { propertyId, ...AD, rent: '1900.00' });
    const { url } = await call('take_applications', { listingId: nextAd, isOn: true });
    // #then
    expect(url).toBe(`${env.APP_URL}/home/${code}`);
    expect((await readSign(strangerAt(), code)).ads).toMatchObject([{ rent: '1900.00' }]);
  });

  it('shows every unit that is for rent, and only the newest ad for each', async () => {
    // #given
    const { call, propertyId, clusterId } = await setUp({ building: 'duplex', kind: 'multi_family' });
    const { units } = await call('set_units', { propertyId, units: [{ name: 'A' }, { name: 'B' }] });
    const [unitA, unitB] = units.map(({ id }: { id: string }) => id);
    const adFor = async (unitId: string, headline: string) =>
      (await call('create_listing', { propertyId, unitId, ...AD, headline })).id;
    const ads = [await adFor(unitA, 'Old A'), await adFor(unitA, 'New A'), await adFor(unitB, 'B')];
    // #when
    const codes = [];
    for (const ad of ads) codes.push(await openForAll(call, clusterId, ad));
    // #then
    const sign = await readSign(strangerAt(), codes[0] ?? '');
    expect([new Set(codes).size, sign.ads.map(({ headline }) => headline)]).toEqual([1, ['New A', 'B']]);
  });

  it('shows the photos of the ad, and no other file', async () => {
    // #given
    const { call, clusterId, propertyId, listingId, open } = await setUp();
    const add = async (name: string) => {
      const { uploadUrl } = await call('create_upload', { clusterId, kind: 'photo', name, propertyId });
      return (await sendFile(uploadUrl, JPEG)).id;
    };
    const [front, private_] = [await add('front.jpg'), await add('our kids.jpg')];
    await call('update_listing', { listingId, photoIds: [front] });
    const code = await open();
    // #then
    expect((await readSignPhoto(strangerAt(), code, front)).file).toMatchObject({ id: front, name: 'Photo' });
    expect(await errorCode(readSignPhoto(strangerAt(), code, private_))).toBe('not_found');
  });

  it('makes the house on the home screen look for rent', async () => {
    const { call, open } = await setUp();
    await open();
    const home: Home = await call('get_home', { today: '2026-12-23' });
    expect(home.homes[0]?.outside).toEqual([{ kind: 'sign' }]);
  });
});

describe('a photo in the ad', () => {
  it('never goes to a stranger the way the phone wrote it', async () => {
    // #given
    const { call, clusterId, propertyId, listingId, open } = await setUp();
    const { uploadUrl } = await call('create_upload', {
      clusterId,
      kind: 'photo',
      name: 'a.jpg',
      propertyId,
    });
    const damaged = new Uint8Array([...JPEG.slice(0, 3), ...new TextEncoder().encode('GPS 30.5, -97.7')]);
    const { id } = await sendFile(uploadUrl, damaged);
    await call('update_listing', { listingId, photoIds: [id] });
    const path = `/api/home/${await open()}/photos/${id}`;
    // #when
    const answers = await Promise.all([path, `${path}?small`].map((url) => browser().fetch(url)));
    // #then
    expect(answers.map(({ status }) => status)).toEqual([404, 404]);
  });
});

describe('taking applications', () => {
  it('needs the owner’s own rules first', async () => {
    const { call, listingId } = await setUp();
    await call('agree_to_papers', { version: PAPER_TERMS_VERSION });
    expect(await errorMessage(call('take_applications', { listingId, isOn: true }))).toMatch(
      /^First write down how you choose/,
    );
  });

  it('needs a name, so that nobody’s email address ends up on a public page', async () => {
    // #given
    const { sam, clusterId, propertyId, call, open } = await setUp();
    await env.DB.prepare(`UPDATE "user" SET name = '' WHERE id = ?`).bind(sam.id).run();
    expect(await errorMessage(open())).toMatch(/^First add your name/);
    // #when
    const { id: ownerId } = await call('create_owner', { clusterId, name: 'Creek LLC', kind: 'llc' });
    await call('set_property_owners', { propertyId, owners: [{ ownerId, percent: 100 }] });
    // #then
    expect((await readSign(strangerAt(), await open())).ads[0]?.rules.landlord).toBe('Creek LLC');
  });

  it.each([
    ['without a rent', { rent: null }, /Set the rent/],
    ['that nobody knows a day for', { availableOn: null }, /available/],
    ['that breaks fair housing rules', { description: 'Perfect for a young couple.' }, /Change “/],
    ['without a way to reach the owner', { contact: null }, /reach you/],
  ])('refuses an ad %s', async (_what, fields, reason) => {
    const { call, listingId, open } = await setUp();
    await call('update_listing', { listingId, ...fields });
    expect(await errorMessage(open())).toMatch(reason);
  });

  it('keeps an ad on the sign from turning into one that couldn’t go up', async () => {
    const { call, listingId, open } = await setUp();
    await open();
    expect(await errorCode(call('update_listing', { listingId, rent: null }))).toBe('invalid_input');
  });

  it('works only in Texas for now', async () => {
    const { open } = await setUp({ state: 'NM', zip: '87101' });
    expect(await errorMessage(open())).toMatch(/written for Texas/);
  });

  it('waits for a person when an AI asks', async () => {
    const { sam, listingId } = await setUp();
    const asked = await asAgent(sam)('take_applications', { listingId, isOn: true }).catch(
      (error: unknown) => error,
    );
    expect(asked).toMatchObject({ code: 'conflict' });
  });

  it('stops when the listing is closed', async () => {
    const { call, listingId, open } = await setUp();
    await open();
    await call('update_listing', { listingId, status: 'closed' });
    expect(await call('get_listing', { listingId })).toMatchObject({ isOpen: false, status: 'closed' });
  });

  it('goes on when the ad comes down from every site', async () => {
    // #given
    const { call, listingId, open } = await setUp();
    await open();
    const post = await call('record_listing_post', { listingId, site: 'Zillow', postedOn: '2026-12-20' });
    // #when
    await call('update_listing_post', { postId: post.id, takenDownOn: '2026-12-23' });
    // #then
    expect(await call('get_listing', { listingId })).toMatchObject({ isOpen: true, status: 'draft' });
  });
});

describe('what an applicant agrees to', () => {
  it('is what they read, and not what the owner changed in the meantime', async () => {
    // #given
    const { call, listingId, open, list } = await setUp();
    const code = await open();
    // #when
    await call('update_listing', { listingId, rent: '1950.00' });
    // #then
    const old = apply(code, listingId, 'Dana Ruiz');
    expect(await errorMessage(old)).toMatch(/^The ad changed while you were typing/);
    await apply(code, listingId, 'Dana Ruiz', { seen: { rent: '1950.00' } });
    expect((await list()).map(({ terms }: { terms: { rent: string } }) => terms.rent)).toEqual(['1950.00']);
  });

  it('is about the unit that they read about', async () => {
    const { listingId, open } = await setUp();
    const seen = { address: '100 Test Creek Dr, Unit A, Round Rock, TX 78664' };
    expect(await errorCode(apply(await open(), listingId, 'Dana Ruiz', { seen }))).toBe('conflict');
  });

  it('can’t be a rule that breaks fair housing rules', async () => {
    const { call, clusterId, listingId, open } = await setUp();
    await open();
    const answers = { ...RULES, rentalHistory: 'No unpaid rent in 5 years. Adults only.' };
    await call('save_usual_answers', { clusterId, paper: 'application', answers });
    const again = call('take_applications', { listingId, isOn: true });
    expect(await errorMessage(again)).toBe('Take “Adults only” out. It can break fair housing rules.');
  });
});

describe('an ad that changes while it’s on the sign', () => {
  async function setUpDuplex() {
    const place = await setUp({ building: 'duplex', kind: 'multi_family' });
    const { call, propertyId, clusterId } = place;
    const { units } = await call('set_units', { propertyId, units: [{ name: 'A' }, { name: 'B' }] });
    const [unitA, unitB] = units.map(({ id }: { id: string }) => id);
    const adFor = async (unitId: string) => {
      const { id } = await call('create_listing', { propertyId, unitId, ...AD });
      return { id: id as string, code: await openForAll(call, clusterId, id) };
    };
    return { ...place, unitA, unitB, adFor };
  }

  it('says on the home screen which unit somebody wants', async () => {
    // #given
    const { call, unitA, adFor } = await setUpDuplex();
    const { id, code } = await adFor(unitA);
    const seen = { address: '100 Test Creek Dr, Unit A, Round Rock, TX 78664' };
    await apply(code, id, 'Dana Ruiz', { seen });
    // #when
    const home = await call('get_home', { today: '2026-12-23' });
    // #then
    expect(home.homes[0].needs).toMatchObject([{ kind: 'application', unit: 'A' }]);
  });

  it('doesn’t turn into one for the whole place when its unit is deleted', async () => {
    const { call, unitB, adFor } = await setUpDuplex();
    const { code } = await adFor(unitB);
    await call('delete_unit', { unitId: unitB });
    expect(await errorCode(readSign(strangerAt(), code))).toBe('not_found');
  });

  it('takes the place of the one for the unit that it moves to', async () => {
    // #given
    const { call, unitA, unitB, adFor } = await setUpDuplex();
    const { id: listingId, code } = await adFor(unitA);
    await adFor(unitB);
    // #when
    await call('update_listing', { listingId, unitId: unitB });
    // #then
    expect((await readSign(strangerAt(), code)).ads.map(({ id }) => id)).toEqual([listingId]);
  });
});

describe('an ad that closes and moves to another unit at once', () => {
  it('leaves the ad of that unit alone', async () => {
    // #given
    const { call, clusterId, propertyId } = await setUp({ building: 'duplex', kind: 'multi_family' });
    const { units } = await call('set_units', { propertyId, units: [{ name: 'A' }, { name: 'B' }] });
    const ads = [];
    let code = '';
    for (const { id: unitId } of units) {
      const { id } = await call('create_listing', { propertyId, unitId, ...AD });
      code = await openForAll(call, clusterId, id);
      ads.push(id);
    }
    // #when
    await call('update_listing', { listingId: ads[0], status: 'closed', unitId: units[1].id });
    // #then
    expect((await readSign(strangerAt(), code)).ads.map(({ id }) => id)).toEqual([ads[1]]);
  });
});

describe('an ad that’s used again', () => {
  const lineOf = async (list: () => Promise<Application[]>) =>
    (await list()).map(({ applicants, turn, isPast }) => [applicants[0]?.name, turn, isPast]);

  /** Dana got a yes, Lee never got an answer, and the ad goes back on the sign that many days later. */
  async function openedAgain(days: number) {
    const place = await setUp();
    const { sam, listingId, open, list } = place;
    const code = await open();
    await apply(code, listingId, 'Dana Ruiz');
    await apply(code, listingId, 'Lee Park', { now: later(1) });
    const [dana] = await list();
    const answer = asPerson(sam, { now: later(2) });
    await answer('answer_application', { applicationId: dana.id, answer: 'yes' });
    const now = later(24 * days);
    await asPerson(sam, { now })('take_applications', { listingId, isOn: true });
    await apply(code, listingId, 'Priya Shah', { now });
    return place;
  }

  it('starts a line of its own, also when nobody closed the listing', async () => {
    const { list } = await openedAgain(300);
    expect(await lineOf(list)).toEqual([
      ['Priya Shah', 1, false],
      ['Lee Park', null, true],
      ['Dana Ruiz', null, true],
    ]);
  });

  it('keeps the place of whoever applied a few days ago and still waits', async () => {
    const { list } = await openedAgain(5);
    expect(await lineOf(list)).toEqual([
      ['Lee Park', 1, false],
      ['Priya Shah', 2, false],
      ['Dana Ruiz', null, true],
    ]);
  });

  it('can give somebody a yes, although somebody had one the last time', async () => {
    const { call, list } = await openedAgain(300);
    const [priya] = await list();
    expect(priya.isTaken).toBe(false);
    const yes = call('answer_application', { applicationId: priya.id, answer: 'yes' });
    expect(await errorCode(yes)).toBe('no error');
  });

  it('still knows that somebody was faster, after the ad went back on the sign', async () => {
    const { list } = await openedAgain(5);
    const taken = (await list()).map(({ applicants, isTaken }: Application) => [
      applicants[0]?.name,
      isTaken,
    ]);
    expect(taken).toEqual([
      ['Lee Park', true],
      ['Priya Shah', false],
      ['Dana Ruiz', false],
    ]);
  });

  it('lets people who apply together finish after a pause', async () => {
    // #given
    const { sam, call, listingId, finish } = await setUpCouple();
    await call('take_applications', { listingId, isOn: false });
    // #when
    await asPerson(sam, { now: later(24 * 30) })('take_applications', { listingId, isOn: true });
    // #then
    expect((await finish(later(24 * 31))).me.name).toBe('Lee Park');
  });

  it('gives no yes to somebody from the last time', async () => {
    // #given
    const { sam, call, listingId, open, list } = await setUp();
    await apply(await open(), listingId, 'Lee Park');
    const [{ id: applicationId }] = await list();
    // #when
    await call('take_applications', { listingId, isOn: false });
    await asPerson(sam, { now: later(24 * 300) })('take_applications', { listingId, isOn: true });
    // #then
    const yes = call('answer_application', { applicationId, answer: 'yes' });
    expect(await errorMessage(yes)).toBe('They applied the last time. Ask them to apply again.');
  });
});

describe('when it will be ready', () => {
  it('is a guess from the end of the lease, with time to clean and repair', async () => {
    // #given
    const { call, propertyId } = await setUp();
    await call('create_lease', leaseInput(propertyId, { endsOn: '2027-01-31' }));
    // #when
    const { id: listingId } = await call('create_listing', { propertyId });
    // #then
    expect(await call('get_listing', { listingId })).toMatchObject({
      availableOn: '2027-02-14',
      isGuess: true,
    });
  });

  it('isn’t a guess anymore once the owner says another day', async () => {
    // #given
    const { call, propertyId } = await setUp();
    await call('create_lease', leaseInput(propertyId, { endsOn: '2027-01-31' }));
    const { id: listingId } = await call('create_listing', { propertyId });
    // #when
    await call('update_listing', { listingId, availableOn: '2027-03-01' });
    // #then
    expect(await call('get_listing', { listingId })).toMatchObject({
      availableOn: '2027-03-01',
      isGuess: false,
    });
  });

  it('is what the owner says when they say it', async () => {
    const { call, propertyId } = await setUp();
    await call('create_lease', leaseInput(propertyId, { endsOn: '2027-01-31' }));
    const { id: listingId } = await call('create_listing', { propertyId, availableOn: '2027-03-01' });
    expect(await call('get_listing', { listingId })).toMatchObject({
      availableOn: '2027-03-01',
      isGuess: false,
    });
  });
});

describe('an application', () => {
  it('has what they wrote, and the paper that they signed, word for word', async () => {
    // #given
    const { listingId, open, list, read } = await setUp();
    // #when
    await apply(await open(), listingId, 'Dana Ruiz', { group: { pets: 'A cat' } });
    // #then
    const [{ id }] = await list();
    const application = await read(id);
    expect(application).toMatchObject({
      status: 'waiting',
      turn: 1,
      income: '4200.00',
      answerBy: '2026-12-30',
      group: { moveInOn: '2027-02-01', people: 1, pets: 'A cat' },
      applicants: [{ name: 'Dana Ruiz', email: 'dana@example.com', typedName: 'Dana Ruiz', checks: {} }],
    });
    const paper = JSON.stringify(application.applicants[0].paper);
    for (const words of [
      RULES.income,
      ACKNOWLEDGMENT,
      'Kim Hart, (512) 555-0177',
      'Nurse at a clinic',
      'A cat',
    ]) {
      expect(paper).toContain(words);
    }
  });

  it('is one application when their phone sends it twice', async () => {
    // #given
    const { listingId, open, list } = await setUp();
    const [code, token] = [await open(), newLink()];
    // #when
    const both = [
      await apply(code, listingId, 'Dana Ruiz', { token }),
      await apply(code, listingId, 'Dana Ruiz', { token }),
    ];
    // #then
    expect([(await list()).length, both.map(({ me }) => me.name)]).toEqual([1, ['Dana Ruiz', 'Dana Ruiz']]);
  });

  it.each([
    ['no income', { about: { income: '' } }],
    ['a Social Security number that nobody asked for', { about: { ssn: '078-05-1120' } }],
    ['fewer people than adults', { others: ['Lee Park'], group: { people: 1 } }],
    ['two adults with one name', { others: ['dana ruiz'] }],
  ])('is refused with %s', async (_what, fields) => {
    const { listingId, open } = await setUp();
    expect(await errorCode(apply(await open(), listingId, 'Dana Ruiz', fields))).toBe('invalid_input');
  });

  it('is refused once the ad is off the sign', async () => {
    const { call, listingId, open } = await setUp();
    const code = await open();
    await call('take_applications', { listingId, isOn: false });
    expect(await errorCode(apply(code, listingId, 'Dana Ruiz'))).toBe('not_found');
  });

  it('can’t be sent for the ad of another property', async () => {
    const [mine, theirs] = [await setUp(), await setUp()];
    await theirs.open();
    expect(await errorCode(apply(await mine.open(), theirs.listingId, 'Dana Ruiz'))).toBe('not_found');
  });

  it('is refused when too many come at once', async () => {
    // #given
    const { listingId, open } = await setUp();
    const code = await open();
    for (let i = 0; i < 10; i++) await apply(code, listingId, `Dana ${i}`);
    // #then
    expect(await errorCode(apply(code, listingId, 'Lee Park'))).toBe('limit_reached');
    expect(await errorCode(apply(code, listingId, 'Lee Park', { now: later(2) }))).toBe('no error');
  });

  it('tells the owner, and gives the applicant their link', async () => {
    // #given
    const { sam, listingId, open } = await setUp();
    const token = newLink();
    // #when
    await apply(await open(), listingId, 'Dana Ruiz', { token });
    // #then
    expect(lastEmailTo(sam.email)).toMatchObject({ subject: 'Dana Ruiz applied for 100 Test Creek Dr' });
    expect(lastEmailTo('dana@example.com')).toMatchObject({
      replyTo: sam.email,
      text: expect.stringContaining(`${env.APP_URL}/application/${token}`),
    });
  });

  it('lights the window until it’s answered', async () => {
    // #given
    const { call, listingId, open, list } = await setUp();
    await apply(await open(), listingId, 'Dana Ruiz');
    const needs = async () => (await call('get_home', { today: '2026-12-23' })).homes[0].needs;
    const [{ id }] = await list();
    expect(await needs()).toMatchObject([
      { kind: 'application', recordId: id, title: 'Dana Ruiz applied', due: '2026-12-30' },
    ]);
    // #when
    await call('answer_application', { applicationId: id, answer: 'yes' });
    // #then
    expect(await needs()).toEqual([]);
  });

  it('goes on lighting the window after the home is rented to somebody else', async () => {
    // #given
    const { sam, call, listingId, open, list } = await setUp();
    const code = await open();
    await apply(code, listingId, 'Dana Ruiz');
    await apply(code, listingId, 'Lee Park', { now: later(1) });
    const [dana] = await list();
    // #when
    await call('answer_application', { applicationId: dana.id, answer: 'yes' });
    await call('update_listing', { listingId, status: 'closed' });
    // #then
    const needsAfter = async (days: number) => {
      const home: Home = await asPerson(sam, { now: later(24 * days) })('get_home', { today: '2026-12-23' });
      return home.homes[0]?.needs.map(({ title }) => title);
    };
    expect([await needsAfter(1), await needsAfter(20)]).toEqual([['Lee Park applied'], []]);
  });

  it('leaves nobody’s name in the log, which stays for good', async () => {
    // #given
    const { sam, clusterId, call, list, finish } = await setUpCouple();
    await finish();
    const [{ id: applicationId, applicants }] = await list();
    await asAgent(sam)('check_applicant', { applicantId: applicants[0].id, what: 'id', on: '2026-12-23' });
    const answer = { applicationId, answer: 'no', because: 'credit', words: 'The score was 540.' };
    const { approvalId } = await asAgent(sam)('answer_application', answer);
    await call('decide_approval', { approvalId, approve: true });
    // #when
    await call('delete_application', { applicationId });
    // #then
    const { results } = await env.DB.prepare(
      `SELECT summary, before_json AS about FROM activity_log WHERE cluster_id = ?1
       UNION ALL SELECT summary, input_json FROM approvals WHERE cluster_id = ?1
       UNION ALL SELECT table_name, old_json FROM row_changes`,
    )
      .bind(clusterId)
      .all();
    expect(JSON.stringify(results)).not.toMatch(/Dana|Lee Park|score was 540/);
  });

  it('isn’t shown to somebody who may only look, and not in their export either', async () => {
    // #given
    const { sam, clusterId, listingId, open, list } = await setUp();
    await apply(await open(), listingId, 'Dana Ruiz');
    const [{ id: applicationId }] = await list();
    const words = 'The score was 540.';
    await asAgent(sam)('answer_application', { applicationId, answer: 'no', because: 'credit', words });
    const viewer = await createUser('Accountant');
    await addMember(clusterId, viewer, 'viewer');
    const call = asPerson(viewer);
    // #then
    expect(await errorCode(call('list_applications', { clusterId }))).toBe('forbidden');
    const { homes } = await call('get_home', { today: '2026-12-23' });
    const kinds = homes.flatMap(({ needs }: Home['homes'][number]) => needs.map(({ kind }) => kind));
    expect(kinds).not.toContain('application');
    const { actor: _, ...base } = contextFor({ userId: '', agentName: null, canWrite: false });
    const zip = await exportEverything({
      ...base,
      actor: { userId: viewer.id, agentName: null, canWrite: true },
    });
    const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(
      Object.values(files)
        .map((bytes) => strFromU8(bytes))
        .join('\n'),
    ).not.toMatch(/Dana|dana@example\.com|Kim Hart|score was 540/);
  });
});

describe('adults who apply together', () => {
  it('count once all of them are done', async () => {
    // #given
    const { sam, list, finish } = await setUpCouple();
    const before = (await list())[0];
    const told = lastEmailTo(sam.email);
    // #when
    await finish(later(48));
    // #then
    const [after] = await list();
    expect([before.turn, before.income, told]).toEqual([null, null, undefined]);
    expect(after).toMatchObject({ turn: 1, income: '8400.00', answerBy: '2027-01-01' });
    expect(lastEmailTo(sam.email)?.subject).toBe('Dana Ruiz and Lee Park applied for 100 Test Creek Dr');
  });

  it('don’t see what the others wrote', async () => {
    const { leesToken } = await setUpCouple();
    const lees = await readMyApplication(strangerAt(), leesToken);
    expect(lees).toMatchObject({
      me: { name: 'Lee Park', signedAt: null, paper: null },
      others: [{ name: 'Dana Ruiz', isDone: true, link: null }],
    });
    expect(JSON.stringify(lees)).not.toContain('4200');
  });

  it('get the same link to pass on again when the first one comes back', async () => {
    const { token, leesToken } = await setUpCouple();
    const again = await readMyApplication(strangerAt(later(1)), token);
    expect(again.others).toEqual([
      { name: 'Lee Park', isDone: false, link: `${env.APP_URL}/application/${leesToken}` },
    ]);
  });

  it('can’t go on once the home is off the sign', async () => {
    const { call, listingId, finish } = await setUpCouple();
    await call('take_applications', { listingId, isOn: false });
    expect(await errorCode(finish())).toBe('conflict');
  });

  it('can’t be read by the first one through the link that they passed on', async () => {
    // #given
    const { leesToken, leesOwn, finish } = await setUpCouple();
    // #when
    await finish();
    // #then
    expect(await errorCode(readMyApplication(strangerAt(), leesToken))).toBe('not_found');
    expect(await readMyApplication(strangerAt(), leesOwn)).toMatchObject({ me: { name: 'Lee Park' } });
    expect(lastEmailTo('lee@example.com')?.text).toContain(`/application/${leesOwn}`);
  });

  it('are done once when the phone of one of them sends it twice', async () => {
    const { finish } = await setUpCouple();
    await finish();
    expect((await finish()).me.signedAt).toBe(NOW.toISOString());
  });

  it('take it back together', async () => {
    // #given
    const { list, leesOwn, finish } = await setUpCouple();
    await finish();
    // #when
    await takeBackApplication(strangerAt(), leesOwn);
    // #then
    expect((await list())[0]).toMatchObject({ status: 'taken_back', turn: null });
    expect(await errorCode(takeBackApplication(strangerAt(), leesOwn))).toBe('conflict');
  });
});

describe('the line', () => {
  it('goes by who finished first, not by who started first', async () => {
    // #given
    const { code, listingId, list, finish } = await setUpCouple();
    await apply(code, listingId, 'Priya Shah', { now: later(1) });
    // #when
    await finish(later(2));
    // #then
    const names = (await list()).map(
      ({ applicants, turn }: { applicants: { name: string }[]; turn: number }) => [turn, applicants[0]?.name],
    );
    expect(names).toEqual([
      [1, 'Priya Shah'],
      [2, 'Dana Ruiz'],
    ]);
  });
});

describe('the days for an answer', () => {
  it.each([
    ['counts from the day in Texas', '2027-01-06T03:00:00.000Z', '2027-01-12'],
    ['is 7 days', '2027-01-06T18:00:00.000Z', '2027-01-13'],
  ])('%s', (_what, finishedAt, last) => {
    expect(answerBy(finishedAt)).toBe(last);
  });

  it('are over on the next working day when the last one is on a weekend', () => {
    // January 9, 2027, is a Saturday.
    const finishedAt = '2027-01-02T18:00:00.000Z';
    expect(['2027-01-11', '2027-01-12'].map((today) => isTooLate(finishedAt, today))).toEqual([false, true]);
  });
});

describe('an answer', () => {
  it('of yes takes the ad off the sign and says so to each of them', async () => {
    // #given
    const { call, list, finish, code, listingId } = await setUpCouple();
    await finish();
    const [{ id: applicationId }] = await list();
    // #when
    const { sentTo } = await call('answer_application', { applicationId, answer: 'yes' });
    // #then
    expect(sentTo).toEqual(['dana@example.com', 'lee@example.com']);
    expect(lastEmailTo('lee@example.com')?.subject).toBe(
      'Yes to your application for 100 Test Creek Dr, Round Rock, TX 78664',
    );
    expect(await errorCode(readSign(strangerAt(), code))).toBe('not_found');
    expect(await call('get_listing', { listingId })).toMatchObject({ isOpen: false, status: 'draft' });
  });

  it('of yes goes to one application only', async () => {
    // #given
    const { call, listingId, open, list } = await setUp();
    const code = await open();
    await apply(code, listingId, 'Dana Ruiz');
    await apply(code, listingId, 'Lee Park', { now: later(1) });
    const [first, second] = await list();
    await call('answer_application', { applicationId: first.id, answer: 'yes' });
    const yesToSecond = () => call('answer_application', { applicationId: second.id, answer: 'yes' });
    expect(await errorMessage(yesToSecond())).toBe('Somebody else has a yes for this home already.');
    // #when
    await call('answer_application', { applicationId: first.id, answer: 'left' });
    // #then
    expect(await errorCode(yesToSecond())).toBe('no error');
  });

  it('waits until all of them are done, and leaves the ad on the sign until then', async () => {
    const { call, list, code } = await setUpCouple();
    const [{ id: applicationId }] = await list();
    expect(await errorMessage(call('answer_application', { applicationId, answer: 'yes' }))).toBe(
      'Not all of them have done their part yet.',
    );
    expect((await readSign(strangerAt(), code)).ads).toHaveLength(1);
  });

  it('of no has to say why', async () => {
    const { call, listingId, open, list } = await setUp();
    await apply(await open(), listingId, 'Dana Ruiz');
    const [{ id: applicationId }] = await list();
    expect(await errorCode(call('answer_application', { applicationId, answer: 'no' }))).toBe(
      'invalid_input',
    );
  });

  it('of no only says that somebody was faster when that’s true', async () => {
    // #given
    const { sam, listingId, open, list } = await setUp();
    const call = asPerson(sam, { now: later(3) });
    const code = await open();
    for (const [i, name] of ['Dana Ruiz', 'Lee Park', 'Priya Shah'].entries()) {
      await apply(code, listingId, name, { now: later(i) });
    }
    const [dana, lee, priya] = await list();
    // #when
    await call('answer_application', { applicationId: lee.id, answer: 'yes' });
    // #then
    const isTaken = (await list()).map((one: { isTaken: boolean }) => one.isTaken);
    const taken = (applicationId: string) =>
      errorCode(call('answer_application', { applicationId, answer: 'no', because: 'taken' }));
    expect([isTaken, await taken(dana.id), await taken(priya.id)]).toEqual([
      [false, true, false],
      'invalid_input',
      'no error',
    ]);
  });

  it('of no tells only the person it’s about what a report said', async () => {
    // #given
    const { call, list, finish } = await setUpCouple();
    await finish();
    const [{ id: applicationId, applicants }] = await list();
    // #when
    await call('answer_application', {
      applicationId,
      answer: 'no',
      because: 'credit',
      reports: [{ applicantId: applicants[1].id, company: SMARTMOVE.company, score: '540 out of 850.' }],
    });
    // #then
    const [danas, lees] = ['dana@example.com', 'lee@example.com'].map((to) => lastEmailTo(to)?.text);
    expect([danas?.includes('report'), lees?.includes(SMARTMOVE.company), lees?.includes('540')]).toEqual([
      false,
      true,
      true,
    ]);
  });

  it('can’t have words that break fair housing rules', async () => {
    const { call, listingId, open, list } = await setUp();
    await apply(await open(), listingId, 'Dana Ruiz');
    const [{ id: applicationId }] = await list();
    const answer = { applicationId, answer: 'no', because: 'other', words: 'Sorry, no kids here.' };
    expect(await errorMessage(call('answer_application', answer))).toMatch(/fair housing/);
  });

  it('doesn’t count when the email didn’t go out', async () => {
    // #given
    const { sam, listingId, open, list } = await setUp();
    const code = await open();
    await apply(code, listingId, 'Dana Ruiz');
    const [{ id: applicationId }] = await list();
    const sendEmail = async () => {
      throw new Error('No email today');
    };
    // #when
    const attempt = asPerson(sam, { tools: { sendEmail } })('answer_application', {
      applicationId,
      answer: 'yes',
    });
    // #then
    expect(await errorCode(attempt)).toBe('unavailable');
    expect((await list())[0]).toMatchObject({ status: 'waiting', answeredAt: null });
    expect((await readSign(strangerAt(), code)).ads).toHaveLength(1);
  });

  it('doesn’t put an ad back on the sign that the owner had taken off', async () => {
    // #given
    const { sam, call, listingId, open, list } = await setUp();
    const code = await open();
    await apply(code, listingId, 'Dana Ruiz');
    await call('take_applications', { listingId, isOn: false });
    const [{ id: applicationId }] = await list();
    const sendEmail = async () => {
      throw new Error('No email today');
    };
    // #when
    await errorCode(
      asPerson(sam, { tools: { sendEmail } })('answer_application', { applicationId, answer: 'yes' }),
    );
    // #then
    expect(await errorCode(readSign(strangerAt(), code))).toBe('not_found');
  });

  it('says who didn’t get theirs, also when two of them share an address', async () => {
    // #given
    const { sam, list, finish } = await setUpCouple();
    await finish();
    await env.DB.prepare("UPDATE applicants SET email = 'home@example.com'").run();
    const [{ id: applicationId }] = await list();
    let sent = 0;
    const sendEmail = async () => {
      sent += 1;
      if (sent > 1) throw new Error('No more email today');
    };
    // #when
    const attempt = asPerson(sam, { tools: { sendEmail } })('answer_application', {
      applicationId,
      answer: 'yes',
    });
    // #then
    expect(await errorMessage(attempt)).toBe('Not every email went out. Call or write to Lee Park yourself.');
  });

  it('waits for a person when an AI wants to send it, with every word to read', async () => {
    // #given
    const { sam, call, listingId, open, list } = await setUp();
    await apply(await open(), listingId, 'Dana Ruiz');
    const [{ id: applicationId }] = await list();
    // #when
    const { approvalId } = await asAgent(sam)('answer_application', { applicationId, answer: 'yes' });
    // #then
    expect(await call('get_approval', { approvalId })).toMatchObject({
      summary: 'Say yes to an application for 100 Test Creek Dr',
      letters: [{ to: 'dana@example.com', subject: expect.stringMatching(/^Yes to/) }],
    });
    expect((await list())[0].status).toBe('waiting');
  });

  it('isn’t shown word for word to somebody who may only look', async () => {
    // #given
    const { sam, clusterId, listingId, open, list } = await setUp();
    await apply(await open(), listingId, 'Dana Ruiz');
    const [{ id: applicationId }] = await list();
    const { approvalId } = await asAgent(sam)('answer_application', { applicationId, answer: 'yes' });
    const viewer = await createUser('Accountant');
    await addMember(clusterId, viewer, 'viewer');
    // #then
    const seen = await asPerson(viewer)('get_approval', { approvalId });
    expect([seen.letters, seen.application]).toEqual([[], null]);
  });

  it('that an AI asks about says who it’s about, also without a letter', async () => {
    // #given
    const { sam, call, listingId, open, list } = await setUp();
    await apply(await open(), listingId, 'Dana Ruiz');
    const [{ id: applicationId }] = await list();
    // #when
    const { approvalId } = await asAgent(sam)('delete_application', { applicationId });
    // #then
    const { application } = await call('get_approval', { approvalId });
    expect(application).toEqual({ id: applicationId, names: 'Dana Ruiz' });
  });

  it('that went wrong halfway names nobody to somebody who may only look', async () => {
    // #given
    const { sam, clusterId, list, finish } = await setUpCouple();
    await finish();
    const [{ id: applicationId }] = await list();
    const { approvalId } = await asAgent(sam)('answer_application', { applicationId, answer: 'yes' });
    let sent = 0;
    const sendEmail = async () => {
      sent += 1;
      if (sent > 1) throw new Error('No more email today');
    };
    const sams = asPerson(sam, { tools: { sendEmail } });
    // #when
    await errorCode(sams('decide_approval', { approvalId, approve: true }));
    // #then
    const viewer = await createUser('Accountant');
    await addMember(clusterId, viewer, 'viewer');
    const [mine] = await sams('list_approvals', { clusterId });
    const [theirs] = await asPerson(viewer)('list_approvals', { clusterId });
    expect([mine.failure.includes('Lee Park'), theirs.failure]).toEqual([true, null]);
  });
});

describe('the letters', () => {
  const terms = {
    ...RULES,
    landlord: 'Sam',
    address: '100 Test Creek Dr, Round Rock, TX 78664',
    rent: '1850.00',
    deposit: null,
  };
  const dana = { id: 'a', name: 'Dana Ruiz' };

  it('say yes without promising more than the lease does', () => {
    expect(yesLetter({ terms, sender: 'Sam' }, [dana]).body).toBe(
      [
        'Hi Dana,',
        'Good news: I’d like to rent you 100 Test Creek Dr, Round Rock, TX 78664.',
        'Next, I’ll send you the lease to read and sign. The home is yours once all of us have signed it. If you have a question, or if you changed your mind, just write back.',
        'Thank you,\nSam',
      ].join('\n\n'),
    );
  });

  it('say no with what federal law wants in it when a report played a part', () => {
    const { body } = noLetter({ terms, sender: 'Sam' }, dana, {
      because: 'credit',
      reports: [{ applicantId: 'a', company: 'Test Screening, 1 Main St, (800) 555-0100' }],
    });
    for (const words of ['Test Screening', 'didn’t make this decision', 'free copy', '60 days', 'dispute']) {
      expect(body).toContain(words);
    }
  });
});

describe('what the owner checked', () => {
  it('is noted for each person, and can be taken back', async () => {
    // #given
    const { call, listingId, open, list, read } = await setUp();
    await apply(await open(), listingId, 'Dana Ruiz');
    const [{ id, applicants }] = await list();
    const check = (what: string, on: string | null) =>
      call('check_applicant', { applicantId: applicants[0].id, what, on });
    // #when
    await check('id', '2026-12-23');
    await check('report', '2026-12-23');
    await check('id', null);
    // #then
    expect((await read(id)).applicants[0].checks).toEqual({ report: '2026-12-23' });
  });
});

describe('an old application', () => {
  it('goes away by itself after 2 years', async () => {
    // #given
    const { listingId, open, list } = await setUp();
    await apply(await open(), listingId, 'Dana Ruiz');
    const at = (day: string) => forgetOldApplications(env.DB, new Date(`${day}T18:00:01.000Z`));
    // #when
    await at('2028-12-22');
    const before = (await list()).length;
    await at('2028-12-23');
    // #then
    expect([before, (await list()).length]).toEqual([1, 0]);
  });

  it('has a link that stops working after 90 days', async () => {
    const { token } = await setUpCouple();
    const codes = await Promise.all(
      [89, 90].map((days) => errorCode(readMyApplication(strangerAt(later(days * 24)), token))),
    );
    expect(codes).toEqual(['no error', 'not_found']);
  });

  it('keeps its ad from being deleted', async () => {
    const { call, listingId, open } = await setUp();
    await apply(await open(), listingId, 'Dana Ruiz');
    expect(await errorCode(call('delete_listing', { listingId }))).toBe('conflict');
  });
});

describe('income next to the rent', () => {
  it.each([
    ['5549.99', '1850.00', 2.9],
    ['5550.00', '1850.00', 3],
    ['5550.00', '0.00', null],
  ])('%s for a rent of %s is %s times', (income, rent, times) => {
    expect(timesTheRent(income, rent)).toBe(times);
  });
});
