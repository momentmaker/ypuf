import { describe, expect, it } from 'vitest';
import { PAPER_TERMS_VERSION } from '../src/shared/papers/index.ts';
import type { Proof, ProofGap } from '../src/shared/proof.ts';
import { JPEG, PDF } from './samples.ts';
import {
  asAgent,
  asPerson,
  createUser,
  errorCode,
  errorMessage,
  leaseInput,
  NOW,
  propertyInput,
  sendFile,
} from './support.ts';

const TODAY = '2026-12-23';

async function setUp(lease: Record<string, unknown> = {}) {
  const sam = await createUser();
  const call = asPerson(sam);
  const { clusterId } = sam;
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  const { id: leaseId } = await call('create_lease', leaseInput(propertyId, lease));
  await call('agree_to_papers', { version: PAPER_TERMS_VERSION });
  const pay = (paidOn: string, amount = '1850.00') => call('record_payment', { leaseId, paidOn, amount });
  const add = async (kind: string, name: string, more = {}, bytes = kind === 'photo' ? JPEG : PDF) => {
    const { uploadUrl } = await call('create_upload', { clusterId, leaseId, kind, name, ...more });
    return (await sendFile(uploadUrl, bytes)).id;
  };
  const give = (fields: Record<string, unknown> = {}) =>
    call('record_notice', { leaseId, kind: 'pay_or_vacate', givenOn: '2026-12-15', how: 'hand', ...fields });
  const proofOf = (about = 'rent', id = leaseId): Promise<{ proof: Proof; gaps: ProofGap[] }> =>
    call('get_proof', { leaseId: id, about, today: TODAY });
  const gapsOf = async (about?: string) => (await proofOf(about)).gaps.map(({ text }) => text).join('\n');
  return { sam, call, clusterId, propertyId, leaseId: leaseId as string, pay, add, give, proofOf, gapsOf };
}

/** Everything on the paper, with nothing for what it leaves open. */
const TO_PAY = { owed: '1850.00', since: '', payHow: '', receivedOn: '', days: '3', contact: '' };
const TO_LEAVE = { why: '', what: '', receivedOn: '', days: '3', contact: '' };

describe('a notice that they got', () => {
  it('keeps every word, and says when their time is over', async () => {
    // #given
    const { call, leaseId, give } = await setUp();
    // #when
    const { leaveBy } = await give({
      answers: { ...TO_PAY, receivedOn: '2026-12-15', payHow: 'check' },
      givenAt: '16:30',
      details: 'To Dana at the door',
      givenBy: 'Sam',
    });
    // #then
    expect(leaveBy).toBe('2026-12-18');
    const [notice] = (await call('get_lease', { leaseId, today: TODAY })).notices;
    expect(notice).toMatchObject({
      title: 'Notice to pay rent or vacate',
      givenOn: '2026-12-15',
      givenAt: '16:30',
      how: 'hand',
      details: 'To Dana at the door',
      files: [],
    });
    expect(JSON.stringify(notice.paper)).toContain(
      'Pay the $1,850. Then you can stay. You can pay by check.',
    );
  });

  it('can be one that the owner’s lawyer wrote', async () => {
    const { call, leaseId, give } = await setUp();
    await give({ kind: 'other', title: 'Notice from my lawyer', leaveBy: '2026-12-20' });
    const [notice] = (await call('get_lease', { leaseId, today: TODAY })).notices;
    expect(notice).toMatchObject({ title: 'Notice from my lawyer', paper: null, leaveBy: '2026-12-20' });
  });

  it('comes with its photos, and only with ones from this lease', async () => {
    // #given
    const { call, leaseId, add, give } = await setUp();
    const other = await setUp();
    const photo = await add('photo', 'At the door.jpg');
    // #when
    await give({ fileIds: [photo] });
    // #then
    const [notice] = (await call('get_lease', { leaseId, today: TODAY })).notices;
    expect(notice.files).toMatchObject([{ id: photo, name: 'At the door.jpg' }]);
    expect(await errorCode(give({ fileIds: [await other.add('photo', 'x.jpg')] }))).toBe('invalid_input');
  });

  it('gets its photo back when somebody deleted it by mistake', async () => {
    // #given
    const { call, clusterId, leaseId, add, give } = await setUp();
    const photo = await add('photo', 'At the door.jpg');
    await give({ fileIds: [photo] });
    const filesNow = async () =>
      (await call('get_lease', { leaseId, today: TODAY })).notices[0].files.map(
        ({ id }: { id: string }) => id,
      );
    // #when
    await call('delete_file', { fileId: photo });
    const without = await filesNow();
    await call('put_back_files', { clusterId, fileIds: [photo] });
    // #then
    expect([without, await filesNow()]).toEqual([[], [photo]]);
  });

  it('lights the window until the rent is paid', async () => {
    // #given
    const { call, leaseId, give, pay } = await setUp();
    await pay('2026-10-01', '3700.00');
    await give({ answers: { ...TO_PAY, receivedOn: '2026-12-15' } });
    const kinds = async () =>
      (await call('get_lease', { leaseId, today: TODAY })).deadlines.map(
        ({ kind }: { kind: string }) => kind,
      );
    // #when
    const before = await kinds();
    await pay('2026-12-20');
    // #then
    expect([before, await kinds()]).toEqual([['notice'], []]);
  });

  it('that they paid doesn’t come back with the next month’s rent', async () => {
    // #given
    const { call, leaseId, give, pay } = await setUp({ countFrom: '2026-12-01', graceDays: 3 });
    await give({ givenOn: '2026-12-05', answers: TO_PAY });
    await pay('2026-12-07');
    // #when
    const { deadlines } = await call('get_lease', { leaseId, today: '2027-01-02' });
    // #then
    expect(deadlines.map(({ kind }: { kind: string }) => kind)).not.toContain('notice');
  });

  it('is over once the owner renews the lease, but not when the renewal was there before', async () => {
    // #given
    const lease = { endsOn: '2026-12-31' };
    const next = { startsOn: '2027-01-01', endsOn: '2027-12-31' };
    const [after, before] = [await setUp(lease), await setUp(lease)];
    const notice = { kind: 'vacate', answers: TO_LEAVE };
    const showsNotice = async ({ call, leaseId }: typeof after) =>
      JSON.stringify((await call('get_lease', { leaseId, today: TODAY })).deadlines).includes('"notice"');
    // #when
    const later = ({ sam }: typeof after) => asPerson(sam, { now: new Date(NOW.getTime() + 60_000) });
    await after.give(notice);
    await later(after)('renew_lease', { leaseId: after.leaseId, ...next });
    await before.call('renew_lease', { leaseId: before.leaseId, ...next });
    await later(before)('record_notice', {
      leaseId: before.leaseId,
      ...notice,
      givenOn: '2026-12-15',
      how: 'hand',
    });
    // #then
    expect([await showsNotice(after), await showsNotice(before)]).toEqual([false, true]);
  });

  it('counts from the day they got it when the paper leaves the day open', async () => {
    const { give } = await setUp();
    const { leaveBy } = await give({
      givenOn: '2026-12-01',
      answers: { ...TO_PAY, days: '30' },
    });
    expect(leaveBy).toBe('2026-12-31');
  });

  it('needs everything that is on the paper, and never guesses it', async () => {
    const { give } = await setUp();
    const { owed: _owed, receivedOn: _receivedOn, ...others } = TO_PAY;
    expect(await errorMessage(give({ answers: others }))).toMatch(/Missing: owed, receivedOn/);
  });

  it('stops waiting once they left, also when that is noted on the renewal', async () => {
    // #given
    const { sam, call, leaseId } = await setUp({ endsOn: '2026-12-31' });
    const { id: newer } = await call('renew_lease', {
      leaseId,
      startsOn: '2027-01-01',
      endsOn: '2027-12-31',
    });
    const later = asPerson(sam, { now: new Date(NOW.getTime() + 60_000) });
    const given = { kind: 'vacate', givenOn: '2026-12-15', how: 'hand', answers: TO_LEAVE };
    await later('record_notice', { leaseId, ...given });
    // #when
    await later('end_lease', { leaseId: newer, movedOutOn: '2026-12-20' });
    // #then
    const { deadlines } = await call('get_lease', { leaseId, today: TODAY });
    expect(deadlines.map(({ kind }: { kind: string }) => kind)).not.toContain('notice');
  });

  it('still counts when it’s about a part of a month that was added as a charge', async () => {
    // #given
    const { call, leaseId, give } = await setUp({ countFrom: '2027-01-01' });
    await call('add_charge', {
      leaseId,
      kind: 'charge',
      on: '2026-12-15',
      amount: '900.00',
      note: 'Half of December',
    });
    // #when
    await give({ givenOn: '2026-12-20', answers: { ...TO_PAY, owed: '900.00' } });
    // #then
    const { deadlines, notices } = await call('get_lease', { leaseId, today: TODAY });
    expect([notices[0].isOver, deadlines.map(({ kind }: { kind: string }) => kind)]).toEqual([
      false,
      ['notice'],
    ]);
  });

  it('is over once they paid for the part of a month that they moved in', async () => {
    // #given
    const { call, leaseId, give, pay } = await setUp({ startsOn: '2026-12-15', countFrom: '2026-12-15' });
    await give({ givenOn: '2026-12-20', answers: { ...TO_PAY, owed: '1014.52' } });
    // #when
    await pay('2026-12-22', '1014.52');
    // #then
    const { notices } = await call('get_lease', { leaseId, today: TODAY });
    expect(notices[0].isOver).toBe(true);
  });

  it('is over when they pay on the very day that they got it', async () => {
    // #given
    const { call, leaseId, give, pay } = await setUp({ countFrom: '2026-12-01' });
    await give({ givenOn: '2026-12-05', answers: TO_PAY });
    // #when
    await pay('2026-12-05');
    // #then
    expect((await call('get_lease', { leaseId, today: TODAY })).notices[0].isOver).toBe(true);
  });

  it('keeps a photo that is in the trash while somebody fixes the time', async () => {
    // #given
    const { call, clusterId, leaseId, add, give } = await setUp();
    const [door, paper] = [await add('photo', 'Door.jpg'), await add('photo', 'Paper.jpg')];
    const { id: noticeId } = await give({ fileIds: [door, paper] });
    await call('delete_file', { fileId: door });
    // #when
    await call('update_notice', { noticeId, givenAt: '16:30', fileIds: [paper] });
    await call('put_back_files', { clusterId, fileIds: [door] });
    // #then
    const [notice] = (await call('get_lease', { leaseId, today: TODAY })).notices;
    expect(notice.files.map(({ id }: { id: string }) => id).toSorted()).toEqual([door, paper].toSorted());
  });

  it('goes without a photo that was moved away, and can still be fixed', async () => {
    // #given
    const { call, clusterId, leaseId, add, give } = await setUp();
    const photo = await add('photo', 'Door.jpg');
    const { id: noticeId } = await give({ fileIds: [photo] });
    const { id: elsewhere } = await call('create_property', propertyInput(clusterId, { street: '9 Elm St' }));
    await call('update_file', { fileId: photo, propertyId: elsewhere });
    const noticeNow = async () => (await call('get_lease', { leaseId, today: TODAY })).notices[0];
    // #when
    const shown = (await noticeNow()).files.map(({ id }: { id: string }) => id);
    await call('update_notice', { noticeId, givenAt: '16:30', fileIds: shown });
    // #then
    expect([shown, (await noticeNow()).givenAt]).toEqual([[], '16:30']);
  });

  it('still shows an earlier one when they only did what the last one asked for', async () => {
    // #given
    const { call, leaseId, give, pay } = await setUp({ countFrom: '2026-12-01' });
    await give({ kind: 'vacate', givenOn: '2026-12-14', answers: { ...TO_LEAVE, days: '10' } });
    await give({ givenOn: '2026-12-15', answers: TO_PAY });
    // #when
    await pay('2026-12-16');
    // #then
    const { deadlines } = await call('get_lease', { leaseId, today: TODAY });
    expect(deadlines).toMatchObject([{ kind: 'notice', due: '2026-12-28' }]);
  });

  it('counts for rent from before the renewal, too', async () => {
    // #given
    const { call, leaseId } = await setUp({ endsOn: '2026-11-30', countFrom: '2026-11-01' });
    const { id: newer } = await call('renew_lease', {
      leaseId,
      startsOn: '2026-12-01',
      endsOn: '2027-11-30',
    });
    // #when
    const given = { kind: 'pay_or_vacate', givenOn: '2026-12-21', how: 'hand', answers: TO_PAY };
    await call('record_payment', { leaseId: newer, paidOn: '2026-12-01', amount: '1850.00' });
    await call('record_notice', { leaseId: newer, ...given });
    // #then
    const { deadlines, notices } = await call('get_lease', { leaseId: newer, today: TODAY });
    expect([deadlines.map(({ kind }: { kind: string }) => kind), notices[0].isOver]).toEqual([
      ['notice'],
      false,
    ]);
  });

  it('counts anew when the owner fixes the day, if the paper left it open', async () => {
    // #given
    const { call, leaseId, give } = await setUp();
    const lastDay = async (receivedOn: string) => {
      const { id: noticeId } = await give({ givenOn: '2026-12-01', answers: { ...TO_PAY, receivedOn } });
      await call('update_notice', { noticeId, givenOn: '2026-12-08' });
      const { notices } = await call('get_lease', { leaseId, today: TODAY });
      return notices.find(({ id }: { id: string }) => id === noticeId).leaveBy;
    };
    // #then
    expect([await lastDay(''), await lastDay('2026-12-01')]).toEqual(['2026-12-11', '2026-12-04']);
  });

  it('can be fixed in all of it when ypuf didn’t write it, and else only in how they got it', async () => {
    // #given
    const { call, leaseId, give } = await setUp();
    const { id: theirs } = await give({ kind: 'other', title: 'Leter', leaveBy: '2026-12-02' });
    const { id: ours } = await give({ answers: TO_PAY });
    // #when
    await call('update_notice', { noticeId: theirs, title: 'Letter', leaveBy: '2026-12-20' });
    const refused = await errorCode(call('update_notice', { noticeId: ours, leaveBy: '2026-12-31' }));
    // #then
    const { notices } = await call('get_lease', { leaseId, today: TODAY });
    expect(refused).toBe('invalid_input');
    expect(notices.find(({ id }: { id: string }) => id === theirs)).toMatchObject({
      title: 'Letter',
      leaveBy: '2026-12-20',
    });
  });

  it('isn’t kept with a blank where ypuf couldn’t read the answer', async () => {
    const { give } = await setUp();
    const attempt = give({ answers: { ...TO_PAY, owed: '1850 dollars' } });
    expect(await errorMessage(attempt)).toMatch(/can’t read “1850 dollars”/);
  });

  it('can be noted by an AI, and only deleted with a yes', async () => {
    const { sam, leaseId } = await setUp();
    const claude = asAgent(sam);
    const { id: noticeId } = await claude('record_notice', {
      leaseId,
      kind: 'other',
      givenOn: '2026-12-15',
      how: 'mail',
    });
    expect((await claude('delete_notice', { noticeId })).status).toBe('needs_approval');
  });

  it('that ypuf didn’t write can’t have answers', async () => {
    const { give } = await setUp();
    expect(await errorMessage(give({ kind: 'other', answers: {} }))).toMatch(/didn’t write this one/);
  });
});

describe('the records for a judge', () => {
  it('go back to the first lease, over a renewal', async () => {
    // #given
    const { call, leaseId, pay, add, proofOf } = await setUp({ endsOn: '2026-11-30' });
    const first = await add('document', 'Lease 2026.pdf');
    await pay('2026-10-01');
    const { id: newer } = await call('renew_lease', {
      leaseId,
      startsOn: '2026-12-01',
      endsOn: '2027-11-30',
      rent: '1900.00',
    });
    // #when
    const { proof } = await proofOf('rent', newer);
    // #then
    expect(proof).toMatchObject({
      address: '100 Test Creek Dr, Round Rock, TX 78664',
      leases: [{ rent: '1850.00' }, { rent: '1900.00' }],
      history: { unpaidCents: 375_000, unpaidSince: '2026-11-01' },
      files: [{ id: first, name: 'Lease 2026.pdf', signed: null }],
    });
  });

  it('go on to the newest lease when somebody asks about an earlier one', async () => {
    // #given
    const { call, leaseId, proofOf } = await setUp({ endsOn: '2026-11-30' });
    const { id: newer } = await call('renew_lease', {
      leaseId,
      startsOn: '2026-12-01',
      endsOn: '2027-11-30',
    });
    // #when
    const [older, newest] = [await proofOf('rent', leaseId), await proofOf('rent', newer)];
    // #then
    expect(older.proof).toEqual(newest.proof);
  });

  it('end with the day they left, also when a renewal was signed that never started', async () => {
    // #given
    const { call, leaseId, pay, proofOf } = await setUp({ endsOn: '2026-12-31', countFrom: '2026-10-01' });
    const { id: newer } = await call('renew_lease', {
      leaseId,
      startsOn: '2027-01-01',
      endsOn: '2027-12-31',
    });
    await pay('2026-10-01');
    // #when
    await call('end_lease', { leaseId: newer, movedOutOn: '2026-11-15' });
    // #then
    const { balance } = await call('get_lease', { leaseId, today: TODAY });
    expect([(await proofOf('rent', newer)).proof.history.unpaidCents, balance]).toEqual([185_000, '1850.00']);
  });

  it('have the photo of a paper lease, whoever added it, and not the ones of a notice', async () => {
    // #given
    const { add, give, proofOf } = await setUp();
    const lease = await add('photo', 'Lease page 1.jpg');
    await give({ fileIds: [await add('photo', 'At the door.jpg')] });
    // #then
    expect((await proofOf()).proof.files).toMatchObject([{ id: lease, kind: 'photo' }]);
  });

  it('keep fees apart from the rent', async () => {
    const { call, leaseId, proofOf } = await setUp();
    await call('add_charge', { leaseId, kind: 'late_fee', on: '2026-11-05', amount: '75.00' });
    const { proof } = await proofOf();
    expect([proof.charges, proof.history.lines.some(({ cents }) => cents === 7_500)]).toEqual([
      [{ on: '2026-11-05', what: 'late_fee', amount: '75.00', note: null }],
      false,
    ]);
  });

  it('have only messages that went out', async () => {
    // #given
    const { call, leaseId, proofOf } = await setUp();
    const write = async (subject: string) =>
      (await call('draft_message', { leaseId, subject, body: 'Hi Dana' })).id;
    await write('Never sent');
    await call('send_message', { messageId: await write('Rent for December') });
    // #then
    expect((await proofOf()).proof.messages.map(({ subject }) => subject)).toEqual(['Rent for December']);
  });

  it('have each room on the day they came and on the day they left', async () => {
    // #given
    const { call, leaseId, add, proofOf } = await setUp();
    const before = await add('photo', 'a.jpg', { moment: 'in', room: 'Kitchen' });
    const after = await add('photo', 'b.jpg', { moment: 'out', room: 'Kitchen' });
    await call('note_condition', { leaseId, moment: 'out', room: 'Kitchen', note: 'The counter is burned' });
    // #then
    expect((await proofOf('deposit')).proof.rooms).toMatchObject([
      {
        room: 'Kitchen',
        in: { note: null, photos: [{ id: before }] },
        out: { note: 'The counter is burned', photos: [{ id: after }] },
      },
    ]);
  });

  it('have every note about a room, also one from a renewal', async () => {
    // #given
    const { call, leaseId, proofOf } = await setUp({ endsOn: '2026-11-30' });
    const { id: newer } = await call('renew_lease', {
      leaseId,
      startsOn: '2026-12-01',
      endsOn: '2027-11-30',
    });
    const kitchen = { moment: 'in', room: 'Kitchen' };
    await call('note_condition', { ...kitchen, leaseId, note: 'Clean' });
    await call('note_condition', { ...kitchen, leaseId: newer, note: 'New counters' });
    // #then
    expect((await proofOf('deposit')).proof.rooms[0]?.in.note).toBe('Clean\nNew counters');
  });

  it('don’t have repairs from before they moved in', async () => {
    const { call, propertyId, proofOf } = await setUp({ startsOn: '2026-12-25', countFrom: '2026-12-25' });
    await call('create_repair', { propertyId, title: 'Old leak' });
    expect((await proofOf()).proof.repairs).toEqual([]);
  });
});

describe('what is missing', () => {
  it('is the lease and the notice at first', async () => {
    const { gapsOf } = await setUp();
    expect(await gapsOf()).toMatch(/no lease here.*No notice is noted/s);
  });

  it('is nothing once all of it is there', async () => {
    // #given
    const { call, clusterId, propertyId, add, give, gapsOf } = await setUp();
    const { id: ownerId } = await call('create_owner', { clusterId, name: 'Sam Fox', kind: 'person' });
    await call('set_property_owners', { propertyId, owners: [{ ownerId, percent: 100 }] });
    await add('document', 'Lease.pdf');
    const fileIds = [await add('photo', 'At the door.jpg')];
    await give({ answers: { ...TO_PAY, owed: '5550.00', receivedOn: '2026-12-15' }, fileIds });
    // #then
    expect(await gapsOf()).toBe('');
  });

  it.each([
    [
      'their time isn’t over',
      { givenOn: '2026-12-22', leaveBy: '2026-12-28' },
      /first day to file is December 29/,
    ],
    ['it gives them less than 3 days', { leaveBy: '2026-12-16' }, /3 days after they got it is December 18/],
    ['it came by email', { how: 'email' }, /agreed to that in writing/],
    ['nobody knows whether they got it', { how: 'other' }, /names four ways/],
  ])('says when %s', async (_what, fields, words) => {
    const { give, gapsOf } = await setUp();
    await give({ kind: 'other', ...fields });
    expect(await gapsOf()).toMatch(words);
  });

  it('says when a tenant who was never late got the wrong notice', async () => {
    // #given
    const { pay, give, gapsOf } = await setUp();
    await pay('2026-10-01');
    await pay('2026-11-01');
    // #when
    await give({ kind: 'vacate' });
    // #then
    expect(await gapsOf()).toMatch(/wants a notice to pay rent or vacate/);
  });

  it('says when the last notice was about rent that they paid since', async () => {
    // #given
    const { pay, give, gapsOf } = await setUp();
    await give({ givenOn: '2026-10-08' });
    // #when
    await pay('2026-10-10');
    // #then
    expect(await gapsOf()).toMatch(/No notice is about the rent that’s open now/);
  });

  it('says that a notice they paid after doesn’t count for a broken lease either', async () => {
    // #given
    const { pay, give, gapsOf } = await setUp();
    await give({ givenOn: '2026-10-08' });
    // #when
    await pay('2026-10-10', '5550.00');
    // #then
    expect(await gapsOf('leaving')).toMatch(/The last notice is over/);
  });

  it('says that a notice from before a renewal is over', async () => {
    // #given
    const { sam, leaseId, give, gapsOf } = await setUp({ endsOn: '2026-12-31' });
    await give({ kind: 'vacate' });
    // #when
    const later = asPerson(sam, { now: new Date(NOW.getTime() + 60_000) });
    await later('renew_lease', { leaseId, startsOn: '2027-01-01', endsOn: '2027-12-31' });
    // #then
    expect(await gapsOf('leaving')).toMatch(/The last notice is over/);
  });

  it('says on which lease to fix it', async () => {
    // #given
    const { sam, call, leaseId, proofOf } = await setUp({ endsOn: '2026-11-30' });
    const { id: newer } = await call('renew_lease', {
      leaseId,
      startsOn: '2026-12-01',
      endsOn: '2027-11-30',
    });
    const later = asPerson(sam, { now: new Date(NOW.getTime() + 60_000) });
    await later('record_notice', { leaseId, kind: 'vacate', givenOn: '2026-12-15', how: 'hand' });
    // #when
    const { gaps } = await proofOf('leaving', newer);
    // #then
    const photo = gaps.find(({ text }) => text.includes('no photo of the notice'));
    expect(photo?.leaseId).toBe(leaseId);
  });

  it('says when nobody knows how many days the notice gives', async () => {
    const { give, gapsOf } = await setUp();
    await give({ kind: 'other', title: 'From my lawyer' });
    expect(await gapsOf()).toMatch(/doesn’t know how many days/);
  });

  it('says that a charge isn’t rent when that is all they owe', async () => {
    const { call, leaseId, gapsOf } = await setUp({ countFrom: '2027-01-01' });
    await call('add_charge', { leaseId, kind: 'charge', on: '2026-12-15', amount: '900.00', note: 'Half' });
    expect(await gapsOf()).toMatch(/A charge doesn’t count as rent here/);
  });

  it('says whose name goes on it when nobody is on record as the owner', async () => {
    const { gapsOf } = await setUp();
    expect(await gapsOf()).toMatch(/Nobody is on record as the owner/);
  });

  it('leaves out Texas law for a rental somewhere else', async () => {
    // #given
    const { call, clusterId } = await setUp();
    const { id: propertyId } = await call(
      'create_property',
      propertyInput(clusterId, { street: '1 Mesa Rd', state: 'NM', zip: '87101' }),
    );
    const { id: leaseId } = await call('create_lease', leaseInput(propertyId));
    await call('record_notice', { leaseId, kind: 'other', givenOn: '2026-12-22', how: 'other' });
    // #then
    const { gaps } = await call('get_proof', { leaseId, about: 'rent', today: TODAY });
    expect(gaps.map(({ text }: ProofGap) => text).join(' ')).not.toMatch(/The law|first day to file/);
  });
});
