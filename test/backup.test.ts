import { env } from 'cloudflare:workers';
import { describe, expect, it, vi } from 'vitest';
import { backUpWhoeverIsDue, FILES_PER_RUN } from '../src/server/backup.ts';
import type { AccountContext } from '../src/server/context.ts';
import { createVault } from '../src/server/vault.ts';
import { FakeBucket } from './fake-bucket.ts';
import { JPEG, PDF } from './samples.ts';
import {
  addMember,
  asAgent,
  asPerson,
  contextFor,
  createUser,
  errorCode,
  errorMessage,
  NOW,
  propertyInput,
  sendFile,
  type TestUser,
} from './support.ts';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const REQUESTS_PER_HOUR = 40;
const HOUSE = 'My rentals/100 Test Creek Dr, Round Rock';
const TODAYS_RECORDS = 'Records/2026-12-23.zip';
const BUCKET = {
  address: 'https://abc123.r2.cloudflarestorage.com/rentals',
  bucket: 'rentals',
  keyId: 'the-key-id',
  secretKey: 'the-secret-key',
};

const later = (ms: number) => new Date(NOW.getTime() + ms);

async function setUp() {
  const sam = await createUser();
  const bucket = new FakeBucket();
  const at = (now: Date, tools: Partial<AccountContext> = {}) =>
    asPerson(sam, { now, tools: { sendToBucket: bucket.send, ...tools } });
  const call = at(NOW);
  const property = await call('create_property', propertyInput(sam.clusterId));
  const upload = async (name: string, overrides: Record<string, unknown> = {}, bytes = JPEG) => {
    const input = { clusterId: sam.clusterId, kind: 'photo', name, propertyId: property.id, ...overrides };
    return sendFile((await call('create_upload', input)).uploadUrl, bytes);
  };
  const connect = (overrides: Partial<typeof BUCKET> = {}) =>
    call('connect_backup', { ...BUCKET, ...overrides });
  const status = async () => (await call('get_backup')).backup;
  return { sam, bucket, at, call, property, upload, connect, status };
}

const manyFiles = (sam: TestUser, count: number) =>
  env.DB.prepare(
    `INSERT INTO files (id, cluster_id, account_id, kind, name, content_type, size_bytes, created_at)
     SELECT 'many-' || value || ?1, ?1, ?2, 'photo', 'Photo ' || value || '.jpg', 'image/jpeg', 5, ?3
     FROM json_each(?4)`,
  )
    .bind(
      sam.clusterId,
      sam.id,
      NOW.toISOString(),
      JSON.stringify(Array.from({ length: count }, (_, i) => i)),
    )
    .run();

function hourlyRun(now: Date, send: (request: Request) => Promise<Response>): Promise<void> {
  const { actor: _, ...tools } = contextFor({ userId: '', agentName: null, canWrite: false }, now);
  return backUpWhoeverIsDue({ ...tools, sendToBucket: send }, REQUESTS_PER_HOUR);
}

/** Every test shares one database, so each hourly run starts with nobody else due. */
const forgetOtherBackups = () => env.DB.prepare('DELETE FROM backups').run();

describe('connecting a bucket', () => {
  it('proves it works by leaving a note there', async () => {
    const { sam, bucket, connect } = await setUp();
    await connect();
    expect(bucket.paths()).toEqual(['READ ME.txt']);
    expect(bucket.folders()).toEqual([
      expect.stringMatching(new RegExp(`^ypuf/${sam.email} since 2026-12-23 [0-9a-f]{4}$`)),
    ]);
  });

  it('signs what it sends, and never sends the secret key itself', async () => {
    const { bucket, connect } = await setUp();
    await connect();
    const headers = [...(bucket.requests[0]?.headers ?? [])].flat().join(' ');
    expect(headers).toMatch(/AWS4-HMAC-SHA256 Credential=the-key-id\/\d{8}\/auto\/s3\/aws4_request/);
    expect(headers).not.toContain(BUCKET.secretKey);
    expect(await bucket.lastSignedWith(BUCKET.keyId, BUCKET.secretKey)).toBe(true);
    expect(await bucket.lastSignedWith(BUCKET.keyId, 'another-secret-key')).toBe(false);
  });

  it('does not follow a bucket that points somewhere else', async () => {
    const { bucket, connect } = await setUp();
    await connect();
    expect(bucket.requests[0]?.redirect).toBe('manual');
  });

  it('shows where backups go, without the keys', async () => {
    const { connect, status } = await setUp();
    await connect();
    const backup = await status();
    expect(backup).toEqual({
      address: 'https://abc123.r2.cloudflarestorage.com',
      bucket: 'rentals',
      folder: expect.stringMatching(/^ypuf\/sam-.+ since 2026-12-23 [0-9a-f]{4}$/),
      finishedAt: null,
      nextAt: NOW.toISOString(),
      isRunning: false,
      filesSent: 0,
      filesWaiting: 0,
      problem: null,
    });
  });

  it('never keeps the secret key where a database reader could use it', async () => {
    const { sam, connect } = await setUp();
    await connect();
    const row = await env.DB.prepare('SELECT * FROM backups WHERE user_id = ?').bind(sam.id).first();
    expect(JSON.stringify(row)).not.toContain(BUCKET.secretKey);
  });

  it('refuses an address that is not a bucket on the internet', async () => {
    const { bucket, connect } = await setUp();
    expect(await errorCode(connect({ address: 'http://169.254.169.254/latest' }))).toBe('invalid_input');
    expect(bucket.requests).toEqual([]);
  });

  it.each([
    [404, 'NoSuchBucket', 'There is no bucket called "rentals"'],
    [403, 'SignatureDoesNotMatch', 'secret access key'],
    [403, 'InvalidAccessKeyId', 'access key ID'],
    [401, 'Unauthorized', 'access key ID'],
    [403, 'AccessDenied', 'read and write'],
    [301, 'PermanentRedirect', 'another region'],
    [400, 'AuthorizationHeaderMalformed', 'another region'],
    [503, 'SlowDown', "isn't answering"],
    [400, 'SomethingElse', '400 SomethingElse'],
  ])('explains a %i %s', async (status, code, words) => {
    const { bucket, connect } = await setUp();
    bucket.refuse(status, code);
    expect(await errorMessage(connect())).toContain(words);
  });

  it('explains when nothing answers', async () => {
    const { bucket, connect } = await setUp();
    bucket.answer(() => Promise.reject(new TypeError('no such host')));
    expect(await errorMessage(connect())).toContain("isn't answering");
  });

  it('explains when the line drops in the middle of an answer', async () => {
    const { bucket, connect } = await setUp();
    const broken = () => new ReadableStream({ start: (controller) => controller.error(new Error('gone')) });
    bucket.answer(async () => new Response(broken(), { status: 400 }));
    expect(await errorMessage(connect())).toContain("isn't answering");
  });

  it('refuses a website that says yes to everything', async () => {
    const { bucket, connect } = await setUp();
    bucket.answer(async () => new Response('<html>Welcome</html>'));
    expect(await errorMessage(connect())).toContain("isn't a storage bucket");
  });

  it('refuses storage that does not keep what it is sent', async () => {
    const { bucket, connect } = await setUp();
    bucket.answer(async () => new Response(null, { headers: { etag: '"lost"' } }), { only: 'READ ME' });
    expect(await errorMessage(connect())).toContain("isn't a storage bucket");
  });

  it('does not repeat what a strange server says', async () => {
    const { bucket, connect } = await setUp();
    bucket.answer(async () => new Response('<Code>call 555-0100 now</Code>', { status: 418 }));
    expect(await errorMessage(connect())).toMatch(/\(418\)\.$/);
  });

  it('remembers nothing about a bucket that refused', async () => {
    const { bucket, connect, status } = await setUp();
    bucket.refuse(404, 'NoSuchBucket');
    await errorCode(connect());
    expect(await status()).toBeNull();
  });

  it('takes a new key for the same bucket without sending everything again', async () => {
    const { call, bucket, connect, upload, status } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    await call('run_backup');
    bucket.takeUploads();
    await connect({ keyId: 'a-new-key-id', secretKey: 'a-new-secret-key' });
    await call('run_backup');
    expect(await bucket.lastSignedWith('a-new-key-id', 'a-new-secret-key')).toBe(true);
    expect(bucket.takeUploads()).toEqual(['READ ME.txt', '2026-12-23.zip']);
    expect(await status()).toMatchObject({ filesSent: 1 });
  });

  it('starts over in another bucket', async () => {
    const { call, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    await call('run_backup');
    await connect({ bucket: 'other' });
    await call('run_backup');
    const copies = [...bucket.objects.keys()].filter((path) => path.endsWith('Kitchen.jpg'));
    expect(copies.map((path) => path.split('/')[0])).toEqual(['rentals', 'other']);
  });

  it('never mixes a new start with what an earlier one left there', async () => {
    const { call, bucket, connect, upload } = await setUp();
    const changed = new Uint8Array([...JPEG, 1]);
    const first = await upload('Kitchen.jpg');
    await connect();
    await call('run_backup');
    await call('delete_file', { fileId: first.id });
    await upload('Kitchen.jpg', {}, changed);
    await call('disconnect_backup');
    await connect();
    await call('run_backup');
    const copies = [...bucket.objects].filter(([path]) => path.endsWith('Kitchen.jpg'));
    expect(copies.map(([, bytes]) => bytes)).toEqual([JPEG, changed]);
  });

  it('waits with a new key until a running backup is done', async () => {
    const { at, bucket, connect } = await setUp();
    await connect();
    const codes: string[] = [];
    const reconnect = async (request: Request) => {
      codes.push(await errorCode(connect({ keyId: 'a-new-key-id' })));
      return bucket.send(request);
    };
    await at(NOW, { sendToBucket: reconnect })('run_backup');
    expect(new Set(codes)).toEqual(new Set(['conflict']));
  });

  it('is only for a person', async () => {
    const { sam } = await setUp();
    expect(await errorCode(asAgent(sam)('connect_backup', BUCKET))).toBe('forbidden');
  });
});

describe('backing up', () => {
  it('sends every file and then the records', async () => {
    const { call, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await upload('Lease', { kind: 'document' }, PDF);
    await connect();
    expect(await call('run_backup')).toEqual({ isDone: true, filesWaiting: 0, problem: null });
    expect(bucket.paths()).toEqual([
      'READ ME.txt',
      `Files/${HOUSE}/Photos/Kitchen.jpg`,
      `Files/${HOUSE}/Documents/Lease.pdf`,
      TODAYS_RECORDS,
    ]);
    expect(bucket.read(`Files/${HOUSE}/Documents/Lease.pdf`)).toEqual(PDF);
  });

  it('writes records that say where each file is', async () => {
    const { sam, call, property, bucket, connect, upload } = await setUp();
    const expense = await call('create_expense', {
      clusterId: sam.clusterId,
      propertyId: property.id,
      spentOn: '2026-06-15',
      amount: '45.10',
      category: 'repairs',
      vendor: 'Home Depot',
    });
    await upload('IMG_1.jpg', { kind: 'receipt', propertyId: undefined, expenseId: expense.id });
    await connect();
    await call('run_backup');
    const path = `Files/${HOUSE}/Receipts/2026-06-15 Home Depot 45.10 IMG_1.jpg`;
    expect(bucket.paths()).toContain(path);
    expect(bucket.readRecord(TODAYS_RECORDS, 'My rentals/Expenses.csv')).toContain(path);
    const everything = JSON.parse(bucket.readRecord(TODAYS_RECORDS, 'everything.json'));
    expect(everything.clusters[0].files).toMatchObject([{ name: 'IMG_1.jpg', path }]);
  });

  it('keeps names with unusual characters', async () => {
    const { call, bucket, connect, upload } = await setUp();
    await upload("Tía's 100% #2 (new) + más.jpg");
    await connect();
    await call('run_backup');
    expect(bucket.paths()).toContain(`Files/${HOUSE}/Photos/Tía's 100% #2 (new) + más.jpg`);
    expect(
      bucket.requests.some(({ url }) => url.includes('T%C3%ADa%27s%20100%25%20%232%20%28new%29%20%2B')),
    ).toBe(true);
  });

  it('sends only what is new the next time', async () => {
    const { call, at, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    await call('run_backup');
    await upload('Garage.jpg');
    bucket.takeUploads();
    await at(later(DAY))('run_backup');
    expect(bucket.takeUploads()).toEqual(['Garage.jpg', '2026-12-24.zip']);
  });

  it('leaves a file where it is when its house is renamed', async () => {
    const { call, at, property, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    await call('run_backup');
    await call('update_property', { propertyId: property.id, street: '102 Test Creek Dr' });
    await at(later(DAY))('run_backup');
    const everything = JSON.parse(bucket.readRecord('Records/2026-12-24.zip', 'everything.json'));
    expect(everything.clusters[0].files[0].path).toBe(`Files/${HOUSE}/Photos/Kitchen.jpg`);
  });

  it('never writes over a file that was deleted in ypuf', async () => {
    const { call, at, bucket, connect, upload } = await setUp();
    const first = await upload('Kitchen.jpg');
    await connect();
    await call('run_backup');
    await call('delete_file', { fileId: first.id });
    await upload('kitchen.jpg', {}, new Uint8Array([...JPEG, 1]));
    await at(later(DAY))('run_backup');
    expect(bucket.read(`Files/${HOUSE}/Photos/Kitchen.jpg`)).toEqual(JPEG);
    expect(bucket.paths()).toContain(`Files/${HOUSE}/Photos/kitchen (2).jpg`);
  });

  it('sends a lot of files in steps, and the records last', async () => {
    const { sam, call, bucket, connect } = await setUp();
    await manyFiles(sam, FILES_PER_RUN + 5);
    await connect();
    expect(await call('run_backup')).toEqual({ isDone: false, filesWaiting: 5, problem: null });
    expect(bucket.paths()).not.toContain(TODAYS_RECORDS);
    expect(await call('run_backup')).toEqual({ isDone: true, filesWaiting: 0, problem: null });
    expect(bucket.paths()).toContain(TODAYS_RECORDS);
  });

  it('covers shared clusters and nothing else', async () => {
    const { sam, bucket, call, connect } = await setUp();
    const ana = await createUser('Ana');
    await asPerson(ana)('rename_cluster', { clusterId: ana.clusterId, name: "Ana's houses" });
    await addMember(ana.clusterId, sam, 'viewer');
    const stranger = await createUser('Stranger');
    await asPerson(stranger)(
      'create_property',
      propertyInput(stranger.clusterId, { street: '666 Secret Ln' }),
    );
    await connect();
    await call('run_backup');
    const everything = bucket.readRecord(TODAYS_RECORDS, 'everything.json');
    expect(everything).toContain("Ana's houses");
    expect(everything).not.toContain('666 Secret Ln');
  });

  it('keeps what got through when the bucket stops answering, and says so', async () => {
    const { call, bucket, connect, upload, status } = await setUp();
    await upload('Kitchen.jpg');
    await upload('Garage.jpg');
    await connect();
    bucket.refuse(503, 'SlowDown', { after: 1 });
    expect(await call('run_backup')).toMatchObject({ isDone: false, filesWaiting: 1 });
    expect(await status()).toMatchObject({
      filesSent: 1,
      filesWaiting: 1,
      problem: expect.stringContaining("isn't answering"),
      nextAt: later(DAY).toISOString(),
    });
  });

  it('picks up where it stopped', async () => {
    const { call, bucket, connect, upload, status } = await setUp();
    await upload('Kitchen.jpg');
    await upload('Garage.jpg');
    await connect();
    bucket.refuse(503, 'SlowDown', { after: 1 });
    await call('run_backup');
    bucket.accept();
    bucket.takeUploads();
    expect(await call('run_backup')).toMatchObject({ isDone: true, problem: null });
    expect(bucket.takeUploads()).toEqual(['Garage.jpg', '2026-12-23.zip']);
    expect(await status()).toMatchObject({ filesSent: 2, filesWaiting: 0, problem: null });
  });

  it('does not count files as sent to a bucket that was connected in the meantime', async () => {
    const { at, bucket, connect, upload, status } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    const switchBuckets = async (request: Request) => {
      await connect({ bucket: 'other' });
      return bucket.send(request);
    };
    expect(await errorCode(at(NOW, { sendToBucket: switchBuckets })('run_backup'))).toBe('conflict');
    expect(await status()).toMatchObject({ bucket: 'other', filesSent: 0, filesWaiting: 1 });
  });

  it('tries again at once when the bucket stumbles', async () => {
    const { call, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    bucket.stumble(503, 1);
    expect(await call('run_backup')).toEqual({ isDone: true, filesWaiting: 0, problem: null });
  });

  it('sends everything again when the bucket was emptied', async () => {
    const { call, at, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    await call('run_backup');
    bucket.objects.clear();
    await at(later(DAY))('run_backup');
    expect(bucket.paths()).toEqual([
      'READ ME.txt',
      `Files/${HOUSE}/Photos/Kitchen.jpg`,
      'Records/2026-12-24.zip',
    ]);
  });

  it('sends everything again when the bucket was deleted and made again', async () => {
    const { call, at, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    await call('run_backup');
    bucket.objects.clear();
    bucket.refuse(404, 'NoSuchBucket');
    expect((await at(later(DAY))('run_backup')).problem).toContain('There is no bucket');
    bucket.accept();
    expect(await at(later(2 * DAY))('run_backup')).toMatchObject({ isDone: true, problem: null });
    expect(bucket.paths()).toContain(`Files/${HOUSE}/Photos/Kitchen.jpg`);
  });

  it('goes on as before when the bucket was only gone for a day', async () => {
    const { call, at, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    await call('run_backup');
    bucket.refuse(404, 'NoSuchBucket');
    await at(later(DAY))('run_backup');
    bucket.accept();
    bucket.takeUploads();
    await at(later(2 * DAY))('run_backup');
    expect(bucket.takeUploads()).toEqual(['2026-12-25.zip']);
  });

  it('sends everything again after reconnecting a bucket that was emptied', async () => {
    const { call, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    await call('run_backup');
    bucket.objects.clear();
    await connect();
    await call('run_backup');
    expect(bucket.paths()).toContain(`Files/${HOUSE}/Photos/Kitchen.jpg`);
  });

  it('carries on with a key that may add files but not look at them', async () => {
    const { call, at, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    await call('run_backup');
    const cannotLook = async (request: Request) =>
      request.method === 'HEAD' ? new Response(null, { status: 403 }) : bucket.send(request);
    bucket.takeUploads();
    await at(later(DAY), { sendToBucket: cannotLook })('run_backup');
    expect(bucket.takeUploads()).toEqual(['2026-12-24.zip']);
  });

  it('sends the rest when one file is refused, and names it', async () => {
    const { call, bucket, connect, upload, status } = await setUp();
    await upload('Huge.jpg');
    await upload('Kitchen.jpg');
    await connect();
    bucket.refuse(400, 'EntityTooLarge', { only: 'Huge.jpg' });
    expect(await call('run_backup')).toEqual({
      isDone: true,
      filesWaiting: 1,
      problem: `"Huge.jpg" didn't make it: abc123.r2.cloudflarestorage.com refused it (400 EntityTooLarge). Everything else is there.`,
    });
    expect(bucket.paths()).toEqual(['READ ME.txt', `Files/${HOUSE}/Photos/Kitchen.jpg`, TODAYS_RECORDS]);
    expect(await status()).toMatchObject({
      filesSent: 1,
      filesWaiting: 1,
      nextAt: later(DAY).toISOString(),
    });
  });

  it('counts the refused files when there are more', async () => {
    const { call, bucket, connect, upload } = await setUp();
    for (const name of ['Huge 1.jpg', 'Huge 2.jpg', 'Huge 3.jpg']) await upload(name);
    await connect();
    bucket.refuse(400, 'EntityTooLarge', { only: 'Huge' });
    expect((await call('run_backup')).problem).toMatch(/^"Huge 1\.jpg" and 2 more didn't make it: /);
  });

  it('sends a refused file the next day, if the bucket takes it then', async () => {
    const { call, at, bucket, connect, upload } = await setUp();
    await upload('Huge.jpg');
    await connect();
    bucket.refuse(400, 'EntityTooLarge', { only: 'Huge.jpg' });
    await call('run_backup');
    bucket.accept();
    expect(await at(later(DAY))('run_backup')).toEqual({ isDone: true, filesWaiting: 0, problem: null });
    expect(bucket.paths()).toContain(`Files/${HOUSE}/Photos/Huge.jpg`);
  });

  it('does not let one file that never gets an answer hold up the others', async () => {
    const { call, bucket, connect, upload } = await setUp();
    await upload('Huge.jpg');
    await upload('Kitchen.jpg');
    await connect();
    bucket.answer(() => Promise.reject(new Error('timed out')), { only: 'Huge.jpg' });
    expect((await call('run_backup')).problem).toContain('Huge.jpg');
    expect(bucket.paths()).toContain(`Files/${HOUSE}/Photos/Kitchen.jpg`);
  });

  it('gives up for the day after two files in a row get no answer', async () => {
    const { call, bucket, connect, upload } = await setUp();
    for (const name of ['One.jpg', 'Two.jpg', 'Three.jpg', 'Four.jpg']) await upload(name);
    await connect();
    bucket.takeUploads();
    bucket.answer(() => Promise.reject(new Error('timed out')), { only: 'Files/' });
    expect(await call('run_backup')).toMatchObject({ isDone: false, filesWaiting: 4 });
    expect(bucket.takeUploads()).toEqual(['One.jpg', 'Two.jpg']);
    bucket.accept();
    expect(await call('run_backup')).toEqual({ isDone: true, filesWaiting: 0, problem: null });
  });

  it('remembers a refused file through all the steps of a big backup', async () => {
    const { sam, call, at, bucket, connect, upload, status } = await setUp();
    await upload('Huge.jpg');
    await manyFiles(sam, FILES_PER_RUN + 5);
    await connect();
    bucket.refuse(400, 'EntityTooLarge', { only: 'Huge.jpg' });
    expect(await call('run_backup')).toEqual({ isDone: false, filesWaiting: 6, problem: null });
    expect(await status()).toMatchObject({ filesSent: FILES_PER_RUN - 1, filesWaiting: 6 });
    bucket.takeUploads();
    expect((await call('run_backup')).problem).toContain('Huge.jpg');
    expect(bucket.takeUploads()).not.toContain('Huge.jpg');
    bucket.accept();
    await at(later(DAY))('run_backup');
    expect(bucket.takeUploads()).toEqual(['Huge.jpg', '2026-12-24.zip']);
  });

  it('only calls it everything in the history when everything is there', async () => {
    const { sam, call, bucket, connect, upload } = await setUp();
    await upload('Huge.jpg');
    await connect();
    const history = async () => {
      const { results } = await env.DB.prepare(
        "SELECT summary FROM activity_log WHERE user_id = ? AND operation = 'run_backup'",
      )
        .bind(sam.id)
        .all<{ summary: string }>();
      return results.map(({ summary }) => summary);
    };
    bucket.refuse(400, 'EntityTooLarge', { only: 'Huge.jpg' });
    await call('run_backup');
    expect(await history()).toEqual([]);
    bucket.accept();
    await call('run_backup');
    expect(await history()).toEqual(['Back up everything to rentals']);
  });

  it('sends nothing more once the account is deleted', async () => {
    const { at, call, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    bucket.takeUploads();
    let isDeleted = false;
    const deleteAccount = async (request: Request) => {
      if (!isDeleted) await call('delete_account');
      isDeleted = true;
      return bucket.send(request);
    };
    expect(await errorCode(at(NOW, { sendToBucket: deleteAccount })('run_backup'))).toBe('conflict');
    expect(bucket.takeUploads()).toEqual([]);
  });

  it('never works on the same backup twice at once', async () => {
    const { at, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    const codes: string[] = [];
    const startAnother = async (request: Request) => {
      codes.push(await errorCode(at(later(MINUTE))('run_backup')));
      return bucket.send(request);
    };
    await at(NOW, { sendToBucket: startAnother })('run_backup');
    expect(new Set(codes)).toEqual(new Set(['conflict']));
  });

  it('says it is running while it is', async () => {
    const { at, bucket, connect, status } = await setUp();
    await connect();
    const seen: unknown[] = [];
    const look = async (request: Request) => {
      seen.push(await status());
      return bucket.send(request);
    };
    await at(NOW, { sendToBucket: look })('run_backup');
    expect(seen[0]).toMatchObject({ isRunning: true, problem: null });
    expect(await status()).toMatchObject({ isRunning: false });
  });

  it('goes on within the hour when the person closed the page partway', async () => {
    await forgetOtherBackups();
    const { at, bucket, connect, upload } = await setUp();
    await upload('Kitchen.jpg');
    await connect();
    const statusAt = async (now: Date) => (await at(now)('get_backup')).backup;
    void at(NOW, { sendToBucket: () => new Promise<Response>(() => {}) })('run_backup');
    await vi.waitFor(async () => expect(await statusAt(NOW)).toMatchObject({ isRunning: true }));
    await hourlyRun(later(HOUR), bucket.send);
    expect(await statusAt(later(HOUR))).toMatchObject({ filesSent: 1, problem: null });
  });

  it('leaves a note in place of a file that cannot be found', async () => {
    const { call, bucket, connect, upload } = await setUp();
    const file = await upload('Kitchen.jpg');
    await env.FILES.delete(file.id);
    await connect();
    await call('run_backup');
    expect(bucket.paths()).toContain(`Files/${HOUSE}/Photos/Kitchen.jpg - MISSING.txt`);
  });

  it('asks for the key again when this install can no longer read it', async () => {
    const { at, connect } = await setUp();
    await connect();
    const moved = at(NOW, { vault: createVault('the install got a new secret') });
    expect((await moved('run_backup')).problem).toContain('Connect your bucket again');
  });

  it('needs a bucket first', async () => {
    const { call } = await setUp();
    expect(await errorCode(call('run_backup'))).toBe('not_found');
  });

  it('can be started by an agent that may make changes', async () => {
    const { sam, bucket, connect } = await setUp();
    await connect();
    const claude = asAgent(sam, { tools: { sendToBucket: bucket.send } });
    expect(await claude('run_backup')).toMatchObject({ isDone: true });
  });
});

describe('the hourly run', () => {
  it('backs up whoever is due, and then waits a week', async () => {
    await forgetOtherBackups();
    const { bucket, connect, status } = await setUp();
    await connect();
    await hourlyRun(NOW, bucket.send);
    expect(await status()).toMatchObject({
      finishedAt: NOW.toISOString(),
      nextAt: later(7 * DAY).toISOString(),
    });
    bucket.requests.length = 0;
    await hourlyRun(later(6 * DAY), bucket.send);
    expect(bucket.requests).toEqual([]);
    await hourlyRun(later(7 * DAY), bucket.send);
    expect(bucket.paths()).toContain('Records/2026-12-30.zip');
  });

  it("carries on when one person's bucket refuses", async () => {
    await forgetOtherBackups();
    const [sam, ana] = [await setUp(), await setUp()];
    await sam.connect();
    await ana.connect({ address: 'https://s3.us-east-2.amazonaws.com' });
    sam.bucket.refuse(403, 'AccessDenied');
    await hourlyRun(NOW, (request) => (request.url.includes('amazonaws') ? ana : sam).bucket.send(request));
    expect(await sam.status()).toMatchObject({ finishedAt: null, nextAt: later(DAY).toISOString() });
    expect(await ana.status()).toMatchObject({ finishedAt: NOW.toISOString(), problem: null });
  });

  it('finishes a big backup over the next hours', async () => {
    await forgetOtherBackups();
    const { sam, bucket, connect, status } = await setUp();
    await manyFiles(sam, 2 * REQUESTS_PER_HOUR);
    await connect();
    await hourlyRun(NOW, bucket.send);
    expect((await status()).filesSent).toBeGreaterThan(FILES_PER_RUN);
    await hourlyRun(later(HOUR), bucket.send);
    expect((await status()).finishedAt).toBeNull();
    await hourlyRun(later(2 * HOUR), bucket.send);
    expect(await status()).toMatchObject({ finishedAt: later(2 * HOUR).toISOString(), filesWaiting: 0 });
  });

  it('is not held up by a run that was cut off', async () => {
    await forgetOtherBackups();
    const [sam, ana] = [await setUp(), await setUp()];
    await sam.at(later(-MINUTE))('connect_backup', BUCKET);
    await ana.connect();
    void hourlyRun(NOW, () => new Promise<Response>(() => {}));
    await vi.waitFor(async () => expect(await sam.status()).toMatchObject({ isRunning: true }));
    await hourlyRun(later(HOUR), ana.bucket.send);
    expect((await ana.status()).finishedAt).not.toBeNull();
    expect((await sam.at(later(HOUR))('get_backup')).backup).toMatchObject({
      isRunning: false,
      problem: 'The last try stopped partway.',
    });
  });

  it('starts with the backups that are not in trouble', async () => {
    await forgetOtherBackups();
    const [sam, ana] = [await setUp(), await setUp()];
    await sam.connect();
    sam.bucket.refuse(403, 'AccessDenied');
    await hourlyRun(NOW, sam.bucket.send);
    await ana.at(later(DAY + HOUR))('connect_backup', BUCKET);
    const order: string[] = [];
    await hourlyRun(later(2 * DAY), async (request) => {
      order.push(decodeURIComponent(request.url).includes(ana.sam.email) ? 'ana' : 'sam');
      return ana.bucket.send(request);
    });
    expect([...new Set(order)]).toEqual(['ana', 'sam']);
  });

  it('leaves a bucket alone that was disconnected while others were served', async () => {
    await forgetOtherBackups();
    const [sam, ana] = [await setUp(), await setUp()];
    await sam.at(later(-MINUTE))('connect_backup', BUCKET);
    await ana.connect();
    const served = new Set<string>();
    await hourlyRun(NOW, async (request) => {
      served.add(decodeURIComponent(request.url).includes(ana.sam.email) ? 'ana' : 'sam');
      if (await ana.status()) await ana.call('disconnect_backup');
      return sam.bucket.send(request);
    });
    expect([...served]).toEqual(['sam']);
  });

  it('gives everyone a turn when others have a lot to send', async () => {
    await forgetOtherBackups();
    const [sam, ben, ana] = [await setUp(), await setUp(), await setUp()];
    for (const { sam: person, connect } of [sam, ben]) {
      await manyFiles(person, 5 * FILES_PER_RUN);
      await connect();
    }
    await hourlyRun(NOW, sam.bucket.send);
    await hourlyRun(later(HOUR), sam.bucket.send);
    await ana.connect();
    await hourlyRun(later(2 * HOUR), sam.bucket.send);
    expect((await ana.status()).finishedAt).not.toBeNull();
  });

  it('sends no more in one hour than a free Cloudflare plan allows', async () => {
    await forgetOtherBackups();
    const together = new FakeBucket();
    for (const files of [FILES_PER_RUN, FILES_PER_RUN, 0, FILES_PER_RUN]) {
      const { sam, connect } = await setUp();
      await manyFiles(sam, files);
      await connect();
    }
    await hourlyRun(NOW, together.send);
    expect(together.requests.length).toBeLessThanOrEqual(REQUESTS_PER_HOUR);
  });
});

describe('telling the owner', () => {
  const homeOf = async (user: TestUser) => (await asPerson(user)('get_home')).mailbox.backupProblem;

  it('stays quiet about a single bad day', async () => {
    await forgetOtherBackups();
    const { sam, bucket, connect } = await setUp();
    await connect();
    bucket.refuse(503, 'SlowDown');
    await hourlyRun(NOW, bucket.send);
    expect(await homeOf(sam)).toBeNull();
  });

  it('speaks up when it fails again, until it works', async () => {
    await forgetOtherBackups();
    const { sam, bucket, connect } = await setUp();
    await connect();
    bucket.refuse(403, 'AccessDenied');
    await hourlyRun(NOW, bucket.send);
    await hourlyRun(later(DAY), bucket.send);
    expect(await homeOf(sam)).toContain('read and write');
    bucket.accept();
    await hourlyRun(later(2 * DAY), bucket.send);
    expect(await homeOf(sam)).toBeNull();
  });

  it('starts counting again after one that worked', async () => {
    const { sam, call, at, bucket, connect } = await setUp();
    await connect();
    bucket.refuse(403, 'AccessDenied');
    await call('run_backup');
    bucket.accept();
    await at(later(DAY))('run_backup');
    bucket.refuse(403, 'AccessDenied');
    await at(later(2 * DAY))('run_backup');
    expect(await homeOf(sam)).toBeNull();
  });

  it('does not count the steps of a big backup as failures', async () => {
    const { sam, call, bucket, connect } = await setUp();
    await manyFiles(sam, 3 * FILES_PER_RUN);
    await connect();
    await call('run_backup');
    await call('run_backup');
    bucket.refuse(403, 'AccessDenied');
    await call('run_backup');
    expect(await homeOf(sam)).toBeNull();
  });

  it('stays quiet while it is trying again', async () => {
    const { sam, call, at, bucket, connect } = await setUp();
    await connect();
    bucket.refuse(403, 'AccessDenied');
    await call('run_backup');
    await call('run_backup');
    bucket.accept();
    const seen: unknown[] = [];
    const look = async (request: Request) => {
      seen.push(await homeOf(sam));
      return bucket.send(request);
    };
    expect(await homeOf(sam)).not.toBeNull();
    await at(NOW, { sendToBucket: look })('run_backup');
    expect(new Set(seen)).toEqual(new Set([null]));
  });
});

describe('a backup that never gets its turn', () => {
  it('is mentioned once it is more than a day late', async () => {
    const { sam, connect } = await setUp();
    await connect();
    const problemAt = async (now: Date) => (await asPerson(sam, { now })('get_home')).mailbox.backupProblem;
    expect(await problemAt(later(23 * HOUR))).toBeNull();
    expect(await problemAt(later(25 * HOUR))).toContain('late');
  });
});

describe('stopping', () => {
  it('forgets the bucket and its key', async () => {
    const { call, connect, status } = await setUp();
    await connect();
    await call('disconnect_backup');
    expect(await status()).toBeNull();
    expect(await errorCode(call('disconnect_backup'))).toBe('not_found');
  });

  it('goes along with the account', async () => {
    const { sam, call, connect } = await setUp();
    await connect();
    await call('delete_account');
    const left = await env.DB.prepare('SELECT count(*) AS count FROM backups WHERE user_id = ?')
      .bind(sam.id)
      .first<{ count: number }>();
    expect(left?.count).toBe(0);
  });
});
