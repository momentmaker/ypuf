import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/server/errors.ts';
import { sweepDeletedFiles } from '../src/server/files.ts';
import { photosFor } from '../src/server/paper-photos.ts';
import { declineByLink, readPaperToSign, readPhotoToSign, signByLink } from '../src/server/signing.ts';
import { photoForPaper, printPhoto } from '../src/server/small-photos.ts';
import type { Block } from '../src/shared/papers/paper.ts';
import { moveInPaper, photosIn } from '../src/shared/papers/walk.ts';
import type { LeaseDetail } from '../src/shared/records.ts';
import { CONSENT_VERSION } from '../src/shared/signing.ts';
import { JPEG, photoOf } from './samples.ts';
import {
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

const ORIGIN = { ip: '203.0.113.9', browser: 'A phone' };
const NEW_ADDRESS = '9 New St, Austin, TX 78701';
const signed = (name: string, note?: string) => ({
  name,
  strokes: null,
  consentVersion: CONSENT_VERSION,
  ...(note !== undefined && { note }),
});

/** Like the real one, which has no Chinese letters. */
async function onlyLatin(...paper: unknown[]): Promise<Uint8Array> {
  const words = JSON.stringify(paper);
  if (/\p{Script=Han}/u.test(words)) throw new AppError('invalid_input', 'The PDF can’t show these letters.');
  return new TextEncoder().encode(`%PDF-1.7 ${words}`);
}

/** Two tenants who move in, a note about the kitchen, and a photo of the bedroom. */
async function setUp() {
  const sam = await createUser();
  const tools = { drawPaper: onlyLatin };
  const call = asPerson(sam, { tools });
  const { id: propertyId } = await call('create_property', propertyInput(sam.clusterId));
  const [dana, lee] = ['dana', 'lee'].map((name) => `${name}-${crypto.randomUUID().slice(0, 8)}@example.com`);
  const tenants = [
    { name: 'Dana Ruiz', email: dana },
    { name: 'Lee Park', email: lee },
  ];
  const { id: leaseId } = await call(
    'create_lease',
    leaseInput(propertyId, { startsOn: '2027-01-03', endsOn: null, countFrom: undefined, tenants }),
  );
  const addPhoto = async (moment: 'in' | 'out', room: string, bytes = JPEG): Promise<string> => {
    const { uploadUrl } = await call('create_upload', {
      clusterId: sam.clusterId,
      kind: 'photo',
      name: `${room}.jpg`,
      leaseId,
      moment,
      room,
    });
    return (await sendFile(uploadUrl, bytes)).id;
  };
  const note = (moment: 'in' | 'out', room: string, words: string) =>
    call('note_condition', { leaseId, moment, room, note: words });
  const walk = async () => {
    await note('in', 'Kitchen', 'A scratch beside the sink');
    return addPhoto('in', 'Bedroom 1');
  };
  const send = () => call('send_walk_through', { leaseId });
  const { actor: _, ...plain } = contextFor({ userId: '', agentName: null, canWrite: false }, NOW);
  const base = { ...plain, ...tools };
  const linkOf = (to = dana) =>
    /\/sign\/([\w-]+)/.exec(sentEmails.findLast((email) => email.to === to)?.text ?? '')?.[1] ?? '';
  const sign = (name: string, more?: string, to = dana) =>
    signByLink(base, linkOf(to), signed(name, more), ORIGIN);
  const signAsOwner = async (signingId: string) => {
    const { signers } = await call('get_signing', { signingId });
    const { id: signerId } = signers.find(({ role }: { role: string }) => role === 'Landlord');
    return call('sign_paper', { signingId, signerId, ...signed('Sam') });
  };
  return { sam, call, leaseId, dana, lee, addPhoto, note, walk, send, base, linkOf, sign, signAsOwner };
}

type All = Awaited<ReturnType<typeof setUp>>;

const headingsIn = (blocks: Block[]) => blocks.flatMap((one) => (one.kind === 'heading' ? [one.text] : []));

describe('sending the walk-through to sign', () => {
  it('has the notes and photos of each room on the way in, and nothing from the way out', async () => {
    // #given
    const { call, note, walk, send, addPhoto } = await setUp();
    const photoId = await walk();
    await note('out', 'Garage', 'Oil on the floor');
    await addPhoto('out', 'Kitchen');
    // #when
    const { id: signingId } = await send();
    const { content } = await call('get_signing', { signingId });
    // #then
    expect([headingsIn(content.blocks), photosIn(content)]).toEqual([['Kitchen', 'Bedroom 1'], [photoId]]);
  });

  it('says the day once when every photo is from the same one', () => {
    const photo = (id: string, words: string) => ({ id, words });
    const captionsFor = (...days: string[]) => {
      const then = { note: null, photos: days.map((day, i) => photo(String(i), day)) };
      const rooms = [{ room: 'Kitchen', in: then, out: { note: null, photos: [] } }];
      const [facts, , , photos] = moveInPaper({
        address: '1 Elm St',
        tenants: ['Dana Ruiz'],
        landlord: 'Sam',
        startsOn: '2027-01-03',
        rooms,
      }).blocks;
      return [facts?.kind === 'facts' && facts.rows.length, photos?.kind === 'photos' && photos.photos];
    };
    expect([captionsFor('Monday', 'Monday'), captionsFor('Monday', 'Tuesday')]).toEqual([
      [3, [photo('0', ''), photo('1', '')]],
      [2, [photo('0', 'Monday'), photo('1', 'Tuesday')]],
    ]);
  });

  it('goes to the addresses on the lease, without asking for them again', async () => {
    // #given
    const { walk, send, base, linkOf, dana, lee } = await setUp();
    await walk();
    // #when
    await send();
    const names = await Promise.all(
      [dana, lee].map(async (to) => (await readPaperToSign(base, linkOf(to))).me.name),
    );
    // #then
    expect(names).toEqual(['Dana Ruiz', 'Lee Park']);
  });

  it.each([
    ['dana ruiz', 'no error'],
    ['Dana', 'invalid_input'],
  ])('takes a new address for “%s” on a lease with Dana Ruiz: %s', async (name, outcome) => {
    // #given
    const { call, walk, leaseId, linkOf } = await setUp();
    await walk();
    const newAddress = `new-${crypto.randomUUID().slice(0, 8)}@example.com`;
    // #when
    const said = await errorCode(call('send_walk_through', { leaseId, emails: { [name]: newAddress } }));
    // #then
    expect([said, linkOf(newAddress) !== '']).toEqual([outcome, outcome === 'no error']);
  });

  it('shows the owner the paper and the addresses before an AI’s goes out', async () => {
    // #given
    const { sam, call, walk, leaseId, lee } = await setUp();
    const photoId = await walk();
    const emails = { 'Dana Ruiz': 'dana-new@example.com' };
    // #when
    const { approvalId } = await asAgent(sam)('send_walk_through', { leaseId, emails });
    const { toSign } = await call('get_approval', { approvalId });
    // #then
    expect([photosIn(toSign.content), toSign.emails]).toEqual([
      [photoId],
      { 'Dana Ruiz': 'dana-new@example.com', 'Lee Park': lee },
    ]);
  });

  it('needs something to show first', async () => {
    const { send } = await setUp();
    expect(await errorMessage(send())).toBe('Add a photo or a note of at least one room first.');
  });

  it('asks for one signature of the landlord', async () => {
    // #given
    const { call, walk, send } = await setUp();
    await walk();
    // #when
    const { id: signingId } = await send();
    const { signers } = await call('get_signing', { signingId });
    // #then
    expect(signers.map(({ role }: { role: string }) => role)).toEqual(['Tenant', 'Tenant', 'Landlord']);
  });
});

describe('looking at it with a link', () => {
  it('shows the photos on the paper, and no others', async () => {
    // #given
    const { walk, send, addPhoto, base, linkOf } = await setUp();
    const photoId = await walk();
    const other = await addPhoto('out', 'Kitchen');
    await send();
    // #when
    const shown = await readPhotoToSign(base, linkOf(), photoId);
    const hidden = readPhotoToSign(base, linkOf(), other);
    // #then
    expect([shown.file.contentType, await errorCode(hidden)]).toEqual(['image/jpeg', 'not_found']);
  });

  it('still shows a photo that the owner deleted in the meantime', async () => {
    // #given
    const { call, walk, send, base, linkOf } = await setUp();
    const photoId = await walk();
    await send();
    await call('delete_file', { fileId: photoId });
    // #when
    const shown = await readPhotoToSign(base, linkOf(), photoId);
    // #then
    expect(shown.file.id).toBe(photoId);
  });

  it('keeps a photo for the paper when the owner deletes it for good, until the paper is done', async () => {
    // #given
    const { sam, call, walk, send, base, linkOf } = await setUp();
    const photoId = await walk();
    const { id: signingId } = await send();
    await call('delete_file', { fileId: photoId });
    await call('delete_files_for_good', { clusterId: sam.clusterId, fileIds: [photoId] });
    const isStored = async () => (await env.FILES.head(photoId)) !== null;
    const forTenant = (await readPhotoToSign(base, linkOf(), photoId)).file.id;
    const forOwner = (await call('read_signing_photo', { signingId, photoId })).file.id;
    // #when
    await call('take_back_signing', { signingId });
    await sweepDeletedFiles(env.DB, env.FILES, NOW);
    // #then
    expect([forTenant, forOwner, await isStored()]).toEqual([photoId, photoId, false]);
  });

  it('keeps a deleted photo as long as an AI’s take-back can still be undone', async () => {
    // #given
    const { sam, call, walk, send } = await setUp();
    const photoId = await walk();
    const { id: signingId } = await send();
    await call('delete_file', { fileId: photoId });
    await call('delete_files_for_good', { clusterId: sam.clusterId, fileIds: [photoId] });
    // #when
    await asAgent(sam)('take_back_signing', { signingId });
    await sweepDeletedFiles(env.DB, env.FILES, NOW);
    // #then
    expect(await env.FILES.head(photoId)).not.toBeNull();
  });

  it('keeps the smaller one of a photo that only the paper still needs', async () => {
    // #given
    const { sam, call, addPhoto, send } = await setUp();
    const photoId = await addPhoto('in', 'Kitchen', await photoOf(80, 60));
    await send();
    await call('delete_file', { fileId: photoId });
    await call('delete_files_for_good', { clusterId: sam.clusterId, fileIds: [photoId] });
    // #when
    await printPhoto(env, photoId);
    // #then
    expect(await env.FILES.head(`print/${photoId}`)).not.toBeNull();
  });

  it('puts what a tenant adds above the signatures, for whoever signs next', async () => {
    // #given
    const { walk, send, sign, base, linkOf, lee } = await setUp();
    await walk();
    await send();
    // #when
    await sign('Dana Ruiz', 'The oven light is out.');
    const { content } = await readPaperToSign(base, linkOf(lee));
    // #then
    expect(content.blocks.slice(-3)).toEqual([
      { kind: 'heading', text: 'Added by Dana Ruiz' },
      { kind: 'text', text: 'The oven light is out.' },
      expect.objectContaining({ kind: 'signatures' }),
    ]);
  });

  it('doesn’t take a note that the PDF can’t show', async () => {
    const { walk, send, sign } = await setUp();
    await walk();
    await send();
    expect(await errorCode(sign('Dana Ruiz', '烤箱灯坏了'))).toBe('invalid_input');
  });

  it('takes no note on any other paper', async () => {
    // #given
    const { call, sam, leaseId, sign, base, linkOf, dana, lee } = await setUp();
    await call('agree_to_papers', { version: '2026-12-25' });
    await call('send_for_signing', {
      clusterId: sam.clusterId,
      paper: 'pets',
      leaseId,
      answers: { pets: 'Milo, a cat', petDeposit: '0', petFee: '0', petRent: '0' },
      emails: { 'Dana Ruiz': dana, 'Lee Park': lee },
    });
    const { walk } = await readPaperToSign(base, linkOf());
    // #when
    const attempt = sign('Dana Ruiz', 'And a parrot.');
    // #then
    expect([walk, await errorCode(attempt)]).toEqual([null, 'invalid_input']);
  });
});

describe('once everyone has signed the walk-through', () => {
  const finished = async () => {
    const all = await setUp();
    await all.walk();
    const { id: signingId } = await all.send();
    await all.sign('Dana Ruiz', 'The oven light is out.');
    await all.sign('Lee Park', undefined, all.lee);
    await all.signAsOwner(signingId);
    return { ...all, signingId };
  };

  it('is done on the list for new tenants', async () => {
    const { call, leaseId, signingId } = await finished();
    const lease: LeaseDetail = await call('get_lease', { leaseId, today: '2026-12-23' });
    expect(lease.moveIn.find(({ what }) => what === 'walk')).toMatchObject({ isDone: true, signingId });
  });

  it('has what the tenant added in the PDF, and says that it came later', async () => {
    const { call, signingId } = await finished();
    const { fileId } = await call('get_signing', { signingId });
    const pdf = await (await env.FILES.get(fileId))?.text();
    expect(pdf).toMatch(/The oven light is out\.[\s\S]*except for what the tenants added under their names/);
  });
});

describe('the photos for a PDF', () => {
  const kitchen = (...ids: string[]) => ({
    title: 'Move-in condition',
    blocks: [{ kind: 'photos' as const, room: 'Kitchen', photos: ids.map((id) => ({ id, words: '' })) }],
  });
  const stored = async (bytes: Uint8Array) => {
    const id = crypto.randomUUID();
    await env.FILES.put(id, bytes);
    return id;
  };

  it('turns into a JPEG in the demo, too, when a PDF can’t hold it as it is', async () => {
    // #given
    const png = await photoOf(80, 60);
    const webp = await env.IMAGES.input(new Blob([png]).stream()).output({ format: 'image/webp' });
    const id = await stored(new Uint8Array(await webp.response().arrayBuffer()));
    // #when
    const photo = (await photosFor(env, kitchen(id), { isDemo: true })).get(id);
    // #then
    expect([...(photo ?? []).slice(0, 2)]).toEqual([0xff, 0xd8]);
  });

  it('are too many when even the smaller ones don’t fit, and says what helps', async () => {
    // #given
    const big = new Uint8Array(8 * 1024 * 1024);
    const ids = await Promise.all([0, 1].map(() => stored(JPEG)));
    await Promise.all(ids.map((id) => env.FILES.put(`paper/${id}`, big)));
    // #when
    const attempt = photosFor(env, kitchen(...ids), { isDemo: false });
    // #then
    expect(await errorMessage(attempt)).toBe(
      'Together, these photos are too big for one PDF. Delete the ones that show the same thing.',
    );
  });

  it('may miss one that is gone by the time everyone has signed', async () => {
    // #given
    const there = await stored(await photoOf(80, 60));
    // #when
    const photos = await photosFor(env, kitchen(there, crypto.randomUUID()), { isDemo: false });
    // #then
    expect([...photos.keys()]).toEqual([there]);
  });
});

describe('a photo in a PDF', () => {
  it('has a smaller copy for a signed paper than for the proof folder, and both go with the photo', async () => {
    // #given
    const { sam, call, addPhoto } = await setUp();
    const id = await addPhoto('in', 'Kitchen', await photoOf(1600, 1200));
    const sizeOf = async (bytes: Uint8Array | null) =>
      (await env.IMAGES.info(new Blob([bytes ?? new Uint8Array()]).stream())) as { width: number };
    // #when
    const [forPaper, forProof] = [await photoForPaper(env, id), await printPhoto(env, id)];
    const widths = [(await sizeOf(forPaper)).width, (await sizeOf(forProof)).width];
    await call('delete_file', { fileId: id });
    await call('delete_files_for_good', { clusterId: sam.clusterId, fileIds: [id] });
    // #then
    const left = await Promise.all([`paper/${id}`, `print/${id}`].map((key) => env.FILES.head(key)));
    expect([widths, left]).toEqual([
      [800, 1000],
      [null, null],
    ]);
  });

  it('is made smaller, as a JPEG', async () => {
    // #given
    const id = crypto.randomUUID();
    const bytes = await photoOf(1600, 1200);
    await env.FILES.put(id, bytes, { httpMetadata: { contentType: 'image/png' } });
    // #when
    const made = await printPhoto(env, id);
    // #then
    expect([...(made ?? []).slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  });
});

describe('the walk-through on the way out', () => {
  /** Dana and Lee lived there until yesterday. The kitchen has notes from both days, and the garage only from the last. */
  const movedOut = async ({ deposit = '1850.00', forwardingAddress = null as string | null } = {}) => {
    const all = await setUp();
    const { call, leaseId, note, addPhoto, dana, base } = all;
    await call('update_lease', { leaseId, startsOn: '2025-01-03', countFrom: '2026-12-01', deposit });
    await note('in', 'Kitchen', 'A scratch beside the sink');
    await note('in', 'Bathroom', 'Clean');
    const before = await addPhoto('in', 'Kitchen');
    const after = await addPhoto('out', 'Kitchen');
    await note('out', 'Garage', 'Oil on the floor');
    await call('end_lease', { leaseId, movedOutOn: '2026-12-22', forwardingAddress });
    const sendOut = () => call('send_walk_through', { leaseId, moment: 'out' });
    const signOut = (name: string, more = {}, to = dana) =>
      signByLink(base, all.linkOf(to), { ...signed(name), ...more }, ORIGIN);
    return { ...all, before, after, sendOut, signOut };
  };
  const sidesIn = (blocks: Block[]) => blocks.flatMap((one) => (one.kind === 'sides' ? [one] : []));

  it('shows each room from the last day next to the first one, and leaves out the others', async () => {
    // #given
    const { call, sendOut, before, after } = await movedOut();
    // #when
    const { id: signingId } = await sendOut();
    const { title, content } = await call('get_signing', { signingId });
    // #then
    const rooms = sidesIn(content.blocks).map(({ about, sides }) => [
      about,
      sides.map(({ text, photos }) => [text, photos.map(({ id }) => id)]),
    ]);
    expect([title, rooms]).toEqual([
      'Move-out condition',
      [
        [
          'Kitchen',
          [
            ['A scratch beside the sink', [before]],
            ['', [after]],
          ],
        ],
        [
          'Garage',
          [
            ['Nothing noted', []],
            ['Oil on the floor', []],
          ],
        ],
      ],
    ]);
  });

  it('says that it isn’t about who pays', async () => {
    const { call, sendOut } = await movedOut();
    const { content } = await call('get_signing', { signingId: (await sendOut()).id });
    expect(content.blocks).toContainEqual({
      kind: 'text',
      text: expect.stringContaining('It doesn’t say who pays for anything.'),
    });
  });

  it('has only the last day when nobody looked at the rooms on the first one', async () => {
    // #given
    const { call, leaseId, addPhoto, sendOut } = await setUp().then((all) => ({
      ...all,
      sendOut: () => all.call('send_walk_through', { leaseId: all.leaseId, moment: 'out' }),
    }));
    const photoId = await addPhoto('out', 'Kitchen');
    await call('end_lease', { leaseId, movedOutOn: '2026-12-22' });
    // #when
    const { content } = await call('get_signing', { signingId: (await sendOut()).id });
    // #then
    expect([sidesIn(content.blocks), photosIn(content)]).toEqual([[], [photoId]]);
  });

  it.each([
    ['nobody noted that they moved out', null, 'Record the move-out first.'],
    ['they leave in January', '2027-01-31', 'They haven’t left yet. Send it on the day they do, or later.'],
  ])('waits when %s', async (_, movedOutOn, words) => {
    const { call, leaseId, note } = await setUp();
    await note('out', 'Kitchen', 'Clean');
    await call('end_lease', { leaseId, movedOutOn });
    const attempt = call('send_walk_through', { leaseId, moment: 'out' });
    expect(await errorMessage(attempt)).toBe(words);
  });

  it('finds the first day on the lease that was renewed', async () => {
    // #given
    const { sam, call, leaseId, note } = await setUp();
    await note('in', 'Kitchen', 'A scratch beside the sink');
    const { id: renewalId } = await call('renew_lease', {
      leaseId,
      startsOn: '2028-01-03',
      endsOn: null,
    });
    await call('note_condition', { leaseId: renewalId, moment: 'out', room: 'Kitchen', note: 'Clean' });
    await call('end_lease', { leaseId: renewalId, movedOutOn: '2028-06-30' });
    // #when
    const later = asPerson(sam, { now: new Date('2028-07-01T18:00:00Z') });
    const { id: signingId } = await later('send_walk_through', { leaseId: renewalId, moment: 'out' });
    const { content } = await call('get_signing', { signingId });
    // #then
    const [facts] = content.blocks;
    expect([facts.rows.slice(1), sidesIn(content.blocks)[0]?.sides.map(({ text }) => text)]).toEqual([
      [
        ['Moved in', 'January 3, 2027'],
        ['Moved out', 'June 30, 2028'],
      ],
      ['A scratch beside the sink', 'Clean'],
    ]);
  });

  it('says in the email what it’s about', async () => {
    const { sendOut, dana } = await movedOut();
    await sendOut();
    const email = sentEmails.findLast(({ to }) => to === dana);
    expect(email?.text).toMatch(/looked like when you moved out[\s\S]*doesn’t say who pays for anything/);
  });

  it('shows the tenant the photos of both days', async () => {
    const { sendOut, base, linkOf, before, after } = await movedOut();
    await sendOut();
    const shown = await Promise.all([before, after].map((id) => readPhotoToSign(base, linkOf(), id)));
    expect(shown.map(({ file }) => file.id)).toEqual([before, after]);
  });

  it('keeps the photos of both days for the paper when the owner deletes them', async () => {
    // #given
    const { sam, call, sendOut, before, after } = await movedOut();
    await sendOut();
    const fileIds = [before, after];
    for (const fileId of fileIds) await call('delete_file', { fileId });
    // #when
    await call('delete_files_for_good', { clusterId: sam.clusterId, fileIds });
    // #then
    const stored = await Promise.all(fileIds.map((id) => env.FILES.head(id)));
    expect(stored.map((one) => one !== null)).toEqual([true, true]);
  });

  it('asks each tenant where the deposit goes, and shows the owner whose address is whose', async () => {
    // #given
    const { call, leaseId, sendOut, signOut, base, linkOf, lee } = await movedOut();
    await sendOut();
    const asks = async (to?: string) => (await readPaperToSign(base, linkOf(to))).asksAddress;
    const asksDana = await asks();
    // #when
    await signOut('Dana Ruiz', { newAddress: NEW_ADDRESS });
    const asksLee = await asks(lee);
    await signOut('Lee Park', { newAddress: '4 Oak Ln, Waco' }, lee);
    // #then
    const { forwardingAddress, newAddresses }: LeaseDetail = await call('get_lease', { leaseId });
    expect([asksDana, asksLee, forwardingAddress, newAddresses]).toEqual([
      true,
      true,
      null,
      [
        { name: 'Dana Ruiz', address: NEW_ADDRESS },
        { name: 'Lee Park', address: '4 Oak Ln, Waco' },
      ],
    ]);
  });

  it('asks again on a new paper, and the last answer counts', async () => {
    // #given
    const { call, leaseId, sendOut, signOut, base, linkOf } = await movedOut();
    const { id: signingId } = await sendOut();
    await signOut('Dana Ruiz', { newAddress: NEW_ADDRESS });
    await call('take_back_signing', { signingId });
    // #when
    const later = { ...base, now: new Date(NOW.getTime() + 60_000) };
    await sendOut();
    const { asksAddress } = await readPaperToSign(base, linkOf());
    await signByLink(later, linkOf(), { ...signed('Dana Ruiz'), newAddress: '4 Oak Ln, Waco' }, ORIGIN);
    // #then
    const { newAddresses }: LeaseDetail = await call('get_lease', { leaseId });
    expect([asksAddress, newAddresses]).toEqual([true, [{ name: 'Dana Ruiz', address: '4 Oak Ln, Waco' }]]);
  });

  it('stays with the same tenant when the owner corrects a name', async () => {
    // #given
    const { call, leaseId, sendOut, signOut, dana, lee } = await movedOut();
    await sendOut();
    await signOut('Dana Ruiz', { newAddress: NEW_ADDRESS });
    // #when
    const tenants = [
      { name: 'Dana Ruiz-Hall', email: dana },
      { name: 'Lee Park', email: lee },
    ];
    await call('update_lease', { leaseId, tenants });
    // #then
    const { newAddresses }: LeaseDetail = await call('get_lease', { leaseId });
    expect(newAddresses).toEqual([{ name: 'Dana Ruiz-Hall', address: NEW_ADDRESS }]);
  });

  it('is forgotten when they stay after all, also for the next time they leave', async () => {
    // #given
    const { sam, call, leaseId, sendOut, signOut } = await movedOut();
    await sendOut();
    await signOut('Dana Ruiz', { newAddress: NEW_ADDRESS });
    const known = async () => {
      const { newAddresses }: LeaseDetail = await call('get_lease', { leaseId });
      const { proof } = await call('get_proof', { leaseId, about: 'deposit' });
      return [newAddresses.length, proof.deposit.hasNewAddress];
    };
    const before = await known();
    // #when
    await call('end_lease', { leaseId, movedOutOn: null });
    const staying = await known();
    const nextYear = asPerson(sam, { now: new Date('2027-12-01T18:00:00Z') });
    await nextYear('end_lease', { leaseId, movedOutOn: '2027-11-30' });
    // #then
    expect([before, staying, await known()]).toEqual([
      [1, true],
      [0, false],
      [0, false],
    ]);
  });

  it('never shows one tenant’s new address to another one, also not in the PDF', async () => {
    // #given
    const { call, sendOut, signOut, signAsOwner, base, linkOf, lee } = await movedOut();
    const { id: signingId } = await sendOut();
    await signOut('Dana Ruiz', { newAddress: NEW_ADDRESS });
    // #when
    const forLee = await readPaperToSign(base, linkOf(lee));
    await signOut('Lee Park', {}, lee);
    await signAsOwner(signingId);
    const { fileId } = await call('get_signing', { signingId });
    const pdf = await (await env.FILES.get(fileId))?.text();
    // #then
    expect([JSON.stringify(forLee).includes('9 New St'), pdf?.includes('9 New St')]).toEqual([false, false]);
  });

  it('keeps each tenant’s address for the owner', async () => {
    // #given
    const { call, sendOut, signOut, lee } = await movedOut();
    const { id: signingId } = await sendOut();
    // #when
    await signOut('Dana Ruiz', { newAddress: NEW_ADDRESS });
    await signOut('Lee Park', { newAddress: '4 Oak Ln, Waco, TX 76701' }, lee);
    // #then
    const { signers } = await call('get_signing', { signingId });
    expect(signers.map(({ newAddress }: { newAddress: string | null }) => newAddress)).toEqual([
      NEW_ADDRESS,
      '4 Oak Ln, Waco, TX 76701',
      null,
    ]);
  });

  it.each([
    ['signed, too', async ({ sign, lee }: All) => sign('Lee Park', undefined, lee)],
    ['said no', async ({ base, linkOf, lee }: All) => declineByLink(base, linkOf(lee), {})],
  ])('has what Dana added on the first day, also when Lee %s', async (_, answer) => {
    // #given
    const all = await setUp();
    const { call, leaseId, walk, send, sign, note } = all;
    await walk();
    await send();
    await sign('Dana Ruiz', 'The oven light is out.');
    await answer(all);
    await note('out', 'Kitchen', 'Oven light broken');
    await call('end_lease', { leaseId, movedOutOn: '2026-12-22' });
    // #when
    const { id: signingId } = await call('send_walk_through', { leaseId, moment: 'out' });
    // #then
    const { content } = await call('get_signing', { signingId });
    expect(content.blocks.slice(2, 4)).toEqual([
      { kind: 'heading', text: 'Added by Dana Ruiz at move-in' },
      { kind: 'text', text: 'The oven light is out.' },
    ]);
  });

  it.each([
    [45, 45, 'no error'],
    [2, 81, 'invalid_input'],
  ])('has room for %s photos from the first day and %s from the last one: %s', async (ins, outs, outcome) => {
    // #given
    const { sam, call, leaseId } = await movedOut();
    const add = (moment: 'in' | 'out', count: number) =>
      Array.from({ length: count }, () =>
        env.DB.prepare(
          `INSERT INTO files (id, cluster_id, account_id, lease_id, kind, name, content_type, size_bytes, created_at,
                              moment, room)
           VALUES (?, ?, ?, ?, 'photo', 'a.jpg', 'image/jpeg', 1, ?, ?, 'Den')`,
        ).bind(crypto.randomUUID(), sam.clusterId, sam.id, leaseId, NOW.toISOString(), moment),
      );
    await env.DB.batch([...add('in', ins), ...add('out', outs)]);
    // #when
    const attempt = call('send_walk_through', { leaseId, moment: 'out' });
    // #then
    expect(await errorCode(attempt)).toBe(outcome);
  });

  it.each([
    ['there is no deposit', { deposit: '0.00' }],
    ['the owner has it already', { forwardingAddress: '1 Elm St, Austin' }],
  ])('doesn’t ask for the address when %s', async (_, facts) => {
    const { sendOut, base, linkOf } = await movedOut(facts);
    await sendOut();
    expect((await readPaperToSign(base, linkOf())).asksAddress).toBe(false);
  });

  it('takes no address from a signature that came too late', async () => {
    // #given
    const { call, leaseId, sendOut, base, linkOf } = await movedOut();
    await sendOut();
    const late = { ...base, now: new Date(NOW.getTime() + 31 * 24 * 60 * 60 * 1000) };
    // #when
    const signature = { ...signed('Dana Ruiz'), newAddress: NEW_ADDRESS };
    const code = await errorCode(signByLink(late, linkOf(), signature, ORIGIN));
    // #then
    const { newAddresses }: LeaseDetail = await call('get_lease', { leaseId });
    expect([code, newAddresses]).toEqual(['conflict', []]);
  });

  it('takes no address on the way in', async () => {
    const { walk, send, base, linkOf } = await setUp();
    await walk();
    await send();
    const attempt = signByLink(base, linkOf(), { ...signed('Dana Ruiz'), newAddress: '9 New St' }, ORIGIN);
    expect(await errorCode(attempt)).toBe('invalid_input');
  });

  it('goes into the proof folder once everyone has signed', async () => {
    // #given
    const { call, leaseId, sendOut, signOut, signAsOwner, lee } = await movedOut();
    const { id: signingId } = await sendOut();
    await signOut('Dana Ruiz', { newAddress: NEW_ADDRESS });
    await signOut('Lee Park', {}, lee);
    // #when
    await signAsOwner(signingId);
    // #then
    const { proof } = await call('get_proof', { leaseId, about: 'deposit' });
    expect([
      proof.files.map(({ signed: paper }: { signed: string }) => paper),
      proof.deposit.hasNewAddress,
      JSON.stringify(proof).includes(NEW_ADDRESS),
    ]).toEqual([['walk_out'], true, false]);
  });
});

describe('the rooms of tenants who renewed', () => {
  it('still have the notes and photos of the first day, and say on which lease each note is', async () => {
    // #given
    const { call, leaseId, note, addPhoto } = await setUp();
    await note('in', 'Kitchen', 'A scratch beside the sink');
    const photoId = await addPhoto('in', 'Kitchen');
    // #when
    const { id: renewalId } = await call('renew_lease', { leaseId, startsOn: '2028-01-03', endsOn: null });
    // #then
    const { condition }: LeaseDetail = await call('get_lease', { leaseId: renewalId });
    expect([condition.notes, condition.photos.map(({ id }) => id)]).toEqual([
      [{ leaseId, moment: 'in', room: 'Kitchen', note: 'A scratch beside the sink' }],
      [photoId],
    ]);
  });
});
