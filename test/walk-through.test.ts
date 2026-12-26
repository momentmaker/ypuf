import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/server/errors.ts';
import { sweepDeletedFiles } from '../src/server/files.ts';
import { photosFor } from '../src/server/paper-photos.ts';
import { readPaperToSign, readPhotoToSign, signByLink } from '../src/server/signing.ts';
import { printPhoto } from '../src/server/small-photos.ts';
import type { Block } from '../src/shared/papers/paper.ts';
import { photosIn, walkPaper } from '../src/shared/papers/walk.ts';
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
      const rooms = [{ room: 'Kitchen', note: null, photos: days.map((day, i) => photo(String(i), day)) }];
      const [facts, , , photos] = walkPaper({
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
    const { canAdd } = await readPaperToSign(base, linkOf());
    // #when
    const attempt = sign('Dana Ruiz', 'And a parrot.');
    // #then
    expect([canAdd, await errorCode(attempt)]).toEqual([false, 'invalid_input']);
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
    await Promise.all(ids.map((id) => env.FILES.put(`print/${id}`, big)));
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
