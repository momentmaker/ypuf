import { env } from 'cloudflare:workers';
import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import type { AccountContext, OwnPdfTools } from '../src/server/context.ts';
import { finishWhatIsSigned, readPaperToSign, readSentPaper, signByLink } from '../src/server/signing.ts';
import {
  type Box,
  emptyBoxes,
  type FactId,
  filledBoxes,
  type Goes,
  initialsOf,
  knownFacts,
  marksFor,
  ownQuestions,
  type Place,
  peopleOn,
  signaturePage,
} from '../src/shared/own-papers.ts';
import { checkPdf, fillPdf, signPdf } from '../src/shared/papers/own-pdf.ts';
import { paperPdf } from '../src/shared/papers/pdf.ts';
import { CONSENT_VERSION } from '../src/shared/signing.ts';
import { writeIn } from '../src/shared/translate.ts';
import { zh } from '../src/shared/zh.ts';
import { FONTS, linesIn, ownLease } from './own-pdfs.ts';
import {
  asAgent,
  asPerson,
  contextFor,
  createUser,
  errorCode,
  leaseInput,
  propertyInput,
  sendFile,
  sentEmails,
  type TestUser,
} from './support.ts';

const at = (y: number): Place => ({ page: 0, x: 1000, y, w: 3000, h: 250 });
let count = 0;
const box = (goes: Goes, place = at(1000)): Box => {
  count += 1;
  return { id: `b${count}`, ...place, goes };
};
const text = (fact: FactId | null, label = '') => box({ kind: 'text', fact, label });
const signature = (who: 'tenant1' | 'tenant2' | 'landlord1') => box({ kind: 'signature', who });

const TWO = { tenants: ['Dana Ruiz', 'Lee Park'], landlords: ['Sam Rivera'] };
const FACTS = {
  today: '2026-12-25',
  landlords: ['Sam Rivera'],
  owners: [],
  landlordEmail: 'sam@example.com',
  address: '118 Cedar Bend, Unit B, Georgetown, TX 78626',
  yearBuilt: null,
  unitCount: 1,
  isSmallBuilding: null,
  bedrooms: null,
  bathrooms: null,
  tenants: [
    { name: 'Dana Ruiz', email: 'dana@example.com', phone: null },
    { name: 'Lee Park', email: null, phone: '512-555-0142' },
  ],
  lease: {
    startsOn: '2027-02-12',
    endsOn: null,
    rent: '2440.00',
    dueDay: 1,
    graceDays: 2,
    deposit: '0.00',
    unpaidRent: '0.00',
    unpaidSince: null,
  },
  saved: {},
  appliances: [],
  rooms: [],
};
const KNOWN = knownFacts(FACTS, TWO);

describe('what goes in a box', () => {
  it('is what ypuf knows, the way a form has it', () => {
    expect(KNOWN).toMatchObject({
      tenants: 'Dana Ruiz, Lee Park',
      tenant2: 'Lee Park',
      tenant3: '',
      tenantPhones: '512-555-0142',
      street: '118 Cedar Bend, Unit B',
      city: 'Georgetown',
      zip: '78626',
      rent: '2,440.00',
      deposit: '',
      startsOn: 'February 12, 2027',
      endsOn: '',
    });
  });

  it('is in English, whatever language the page is in', () => {
    expect(writeIn(zh, () => knownFacts(FACTS, TWO).startsOn)).toBe('February 12, 2027');
  });

  it('gets asked once, however often it is on the paper', () => {
    const boxes = [text(null, 'Pets'), text(null, ' pets '), text('rent'), text('rent'), text('tenant1')];
    expect(ownQuestions(boxes, KNOWN).map(({ id, usual }) => [id, usual])).toEqual([
      ['ask:pets', ''],
      ['rent', '2,440.00'],
    ]);
  });

  it('is the answer when somebody typed one, and what ypuf knows otherwise', () => {
    const boxes = [text('rent'), text('city'), text(null, 'Pets')];
    const filled = filledBoxes(boxes, KNOWN, { rent: '2,500.00' });
    expect([filled.map((one) => one.text), emptyBoxes(boxes, KNOWN, {})]).toEqual([
      ['2,500.00', 'Georgetown'],
      1,
    ]);
  });

  it('is a cross only where somebody ticked', () => {
    const [yes, no] = [box({ kind: 'tick', label: 'Pets' }), box({ kind: 'tick', label: 'Pets' })];
    const filled = filledBoxes([yes, no], KNOWN, { [`tick:${no.id}`]: 'yes' });
    expect(filled.map(({ isTick }) => isTick)).toEqual([true]);
  });

  it('is a signature of whoever has that place', () => {
    const marks = marksFor([signature('tenant2'), signature('landlord1')], TWO);
    expect(marks.map(({ name, role }) => [name, role])).toEqual([
      ['Lee Park', 'Tenant'],
      ['Sam Rivera', 'Landlord'],
    ]);
  });

  it('stays empty for a second tenant when there is only one', () => {
    expect(marksFor([signature('tenant2')], { ...TWO, tenants: ['Dana Ruiz'] })).toEqual([]);
  });
});

describe('who signs', () => {
  it('is whoever the owner typed, or else who is on the lease', () => {
    expect([peopleOn(FACTS, {}).tenants, peopleOn(FACTS, { tenants: 'Ana\n\n Bo ' }).tenants]).toEqual([
      ['Dana Ruiz', 'Lee Park'],
      ['Ana', 'Bo'],
    ]);
  });

  it('gets a line on a page at the end without a box for it', () => {
    const marks = marksFor([signature('tenant1'), box({ kind: 'initials', who: 'tenant2' })], TWO);
    expect(signaturePage('Lease', TWO, marks).blocks.at(-1)).toEqual({
      kind: 'signatures',
      people: [
        { name: 'Lee Park', role: 'Tenant' },
        { name: 'Sam Rivera', role: 'Landlord' },
      ],
    });
  });

  it('has initials', () => {
    expect([initialsOf('Dana Ruiz'), initialsOf('Mary-Ann  de la Cruz')]).toEqual(['DR', 'MADLC']);
  });
});

/** The real thing, with the fonts from the website. */
const ownPdf: OwnPdfTools = {
  check: checkPdf,
  fill: (bytes, boxes) => fillPdf(bytes, boxes, FONTS),
  sign: (bytes, marks, end, signatures) => signPdf(bytes, marks, { end, signatures }, FONTS),
};
const drawPaper: AccountContext['drawPaper'] = (paper, signatures) => paperPdf(paper, FONTS, signatures);
const TOOLS = { ownPdf, drawPaper };

const addFile = async (user: TestUser, bytes: Uint8Array<ArrayBuffer>, name = 'lease.pdf') => {
  const { uploadUrl } = await asPerson(user)('create_upload', {
    clusterId: user.clusterId,
    kind: 'document',
    name,
  });
  return sendFile(uploadUrl, bytes);
};

/** The owner's own lease with boxes for everyone, and two tenants. */
async function setUp() {
  const sam = await createUser('Sam Rivera');
  const { clusterId } = sam;
  const call = asPerson(sam, { tools: TOOLS });
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  const [dana = '', lee = ''] = ['dana', 'lee'].map(
    (name) => `${name}-${crypto.randomUUID().slice(0, 8)}@example.com`,
  );
  const tenants = [
    { name: 'Dana Ruiz', email: dana },
    { name: 'Lee Park', email: lee },
  ];
  const { id: leaseId } = await call('create_lease', leaseInput(propertyId, { tenants }));
  const file = await addFile(sam, await ownLease());
  const { id: ownPaperId } = await call('add_own_paper', { clusterId, fileId: file.id, name: 'NAA lease' });
  const boxes = [text('tenants'), text('rent'), signature('tenant1'), signature('landlord1')];
  await call('save_own_paper', { ownPaperId, boxes });
  const input = { clusterId, ownPaperId, leaseId, emails: { 'Dana Ruiz': dana, 'Lee Park': lee } };
  const send = (more = {}, as = call) => as('send_own_paper', { ...input, ...more });
  const linkOf = (to: string) =>
    /\/sign\/([\w-]+)/.exec(sentEmails.filter((email) => email.to === to).at(-1)?.text ?? '')?.[1] ?? '';
  const { actor: _, ...plain } = contextFor({ userId: '', agentName: null, canWrite: false });
  const base = { ...plain, ...TOOLS };
  const signed = (name: string, strokes: number[][] | null = null) => ({
    name,
    strokes,
    consentVersion: CONSENT_VERSION,
  });
  const sign = (to: string, name: string, strokes?: number[][]) =>
    signByLink(
      base,
      linkOf(to),
      // Nobody knows how old this home is, so the booklet about lead comes with its lease.
      { ...signed(name, strokes), hasOpenedBooklet: true },
      { ip: '203.0.113.9', browser: 'A phone' },
    );
  return {
    sam,
    call,
    clusterId,
    propertyId,
    leaseId,
    dana,
    lee,
    file,
    ownPaperId,
    send,
    linkOf,
    base,
    sign,
    signed,
  };
}

const bytesOf = async (fileId: string) =>
  new Uint8Array((await (await env.FILES.get(fileId))?.arrayBuffer()) ?? new ArrayBuffer());

describe('keeping a PDF of one’s own', () => {
  it('starts without boxes, and says how long it is', async () => {
    const sam = await createUser();
    const file = await addFile(sam, await ownLease({ password: '' }));
    const input = { clusterId: sam.clusterId, fileId: file.id, name: 'My lease' };
    expect(await asPerson(sam, { tools: TOOLS })('add_own_paper', input)).toMatchObject({
      pages: 2,
      isLocked: true,
    });
  });

  it('is only for PDFs', async () => {
    const sam = await createUser();
    const photo = await addFile(sam, new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), 'lease.jpg');
    const attempt = asPerson(sam)('add_own_paper', {
      clusterId: sam.clusterId,
      fileId: photo.id,
      name: 'Lease',
    });
    expect(await errorCode(attempt)).toBe('invalid_input');
  });

  it('can’t take somebody else’s file', async () => {
    const [sam, eve] = [await createUser(), await createUser()];
    const file = await addFile(sam, await ownLease());
    const attempt = asPerson(eve)('add_own_paper', {
      clusterId: eve.clusterId,
      fileId: file.id,
      name: 'Mine now',
    });
    expect(await errorCode(attempt)).toBe('not_found');
  });

  it('keeps it away from the other files', async () => {
    const { call, clusterId, send } = await setUp();
    await send();
    const { found } = await call('search', { query: 'lease.pdf' });
    expect([await call('list_files', { clusterId }), found]).toEqual([[], []]);
  });

  it.each([
    ['over the edge', { x: 9000, w: 2000 }],
    ['nowhere', { w: 0 }],
  ])('refuses a box that is %s', async (_, wrong) => {
    const { call, ownPaperId } = await setUp();
    const attempt = call('save_own_paper', { ownPaperId, boxes: [{ ...text('rent'), ...wrong }] });
    expect(await errorCode(attempt)).toBe('invalid_input');
  });

  it('knows what to fill in for a lease', async () => {
    const { call, ownPaperId, leaseId } = await setUp();
    const { questions } = await call('get_own_paper', { ownPaperId, leaseId });
    expect(questions).toEqual([{ id: 'rent', label: 'Rent a month', isTick: false, usual: '1,850.00' }]);
  });

  it('can’t lose its PDF by deleting the file', async () => {
    const { call, file } = await setUp();
    expect(await errorCode(call('delete_file', { fileId: file.id }))).toBe('conflict');
  });

  it('goes for good, with its file', async () => {
    const { call, clusterId, ownPaperId, file } = await setUp();
    await call('delete_own_paper', { ownPaperId });
    const left = await env.DB.prepare('SELECT count(*) AS count FROM files WHERE id = ?')
      .bind(file.id)
      .first('count');
    expect([await call('list_own_papers', { clusterId }), left]).toEqual([[], 0]);
  });
});

describe('sending one to sign', () => {
  it('shows each tenant the filled-in PDF, and where they sign', async () => {
    const { send, base, linkOf, dana } = await setUp();
    await send();
    const { marks, title } = await readPaperToSign(base, linkOf(dana));
    const pdf = new Uint8Array(await new Response(await readSentPaper(base, linkOf(dana))).arrayBuffer());
    expect([title, marks?.map(({ name }) => name), await checkPdf(pdf)]).toEqual([
      'NAA lease',
      ['Dana Ruiz', 'Sam Rivera'],
      { pages: 2, isLocked: false },
    ]);
  });

  it('calls it what the owner calls it', async () => {
    const { send, dana } = await setUp();
    await send();
    const email = sentEmails.filter(({ to }) => to === dana).at(-1);
    expect(email?.text).toContain('asks you to sign “NAA lease” for 100 Test Creek Dr.');
  });

  it('waits for the owner’s yes when an AI asks', async () => {
    const { send, sam } = await setUp();
    expect((await send({}, asAgent(sam, { tools: TOOLS }))).status).toBe('needs_approval');
  });

  it.each([
    ['there is no tenant', { answers: { tenants: ' ' } }],
    ['there is no landlord', { answers: { landlords: ' ' } }],
    ['a tenant has no email address', { emails: {} }],
    ['there is no rental', { leaseId: undefined, answers: { tenants: 'Dana Ruiz' } }],
  ])('refuses when %s', async (_, more) => {
    const { send } = await setUp();
    expect(await errorCode(send(more))).toBe('invalid_input');
  });

  it('takes an answer for every box, however long its question is', async () => {
    const { send, call, ownPaperId } = await setUp();
    const long = 'What the tenants may do in the garden, on the roof, and by the pool';
    const tick = { ...box({ kind: 'tick', label: 'Pool' }), id: crypto.randomUUID() };
    const boxes = [tick, text(null, long)];
    await call('save_own_paper', { ownPaperId, boxes });
    const answers = { [`tick:${tick.id}`]: 'yes', [`ask:${long.toLowerCase()}`]: 'Anything' };
    expect((await send({ answers })).id).toEqual(expect.any(String));
  });

  it('doesn’t go out for an address that the last page can’t show', async () => {
    const { send, call, propertyId } = await setUp();
    await call('update_property', { propertyId, street: '100 王 Dr' });
    await expect(send()).rejects.toThrow();
  });

  it('leaves no PDF behind when it’s refused', async () => {
    const { send } = await setUp();
    for (let i = 0; i < 20; i += 1) await send();
    const count = async () => (await env.FILES.list()).objects.length;
    const before = await count();
    expect([await errorCode(send()), await count()]).toEqual(['limit_reached', before]);
  });

  it('keeps no copy of what was taken back', async () => {
    const { send, call } = await setUp();
    const { id: signingId } = await send();
    const { own } = await call('get_signing', { signingId });
    await call('take_back_signing', { signingId });
    const left = await env.DB.prepare('SELECT 1 FROM files WHERE id = ?').bind(own.fileId).first();
    expect([left, (await call('get_signing', { signingId })).own]).toEqual([null, null]);
  });

  it('comes back when an AI took it back and the owner undoes that', async () => {
    // #given
    const { sam, send, call, clusterId, base, linkOf, dana } = await setUp();
    const { id: signingId } = await send();
    await asAgent(sam)('take_back_signing', { signingId });
    const [change] = await call('list_ai_changes', { clusterId });
    // #when
    await call('undo_changes', { clusterId, changeIds: [change.id] });
    // #then
    const pdf = await new Response(await readSentPaper(base, linkOf(dana))).arrayBuffer();
    expect((await checkPdf(new Uint8Array(pdf))).pages).toBe(2);
  });

  it('keeps no copy for long, whatever became of it', async () => {
    const { sam, send, call, base } = await setUp();
    const { id: signingId } = await send();
    const { own } = await call('get_signing', { signingId });
    await asAgent(sam)('take_back_signing', { signingId });
    const later = new Date(base.now.getTime() + 61 * 24 * 60 * 60 * 1000);
    await finishWhatIsSigned({ ...base, now: later });
    expect(await env.DB.prepare('SELECT 1 FROM files WHERE id = ?').bind(own.fileId).first()).toBeNull();
  });

  it('leaves nothing behind when the email didn’t go', async () => {
    const { sam, send, call, clusterId } = await setUp();
    const sendEmail = async () => {
      throw new Error('No email today');
    };
    const before = await env.DB.prepare('SELECT count(*) AS count FROM files WHERE cluster_id = ?').bind(
      clusterId,
    );
    const files = async () => before.first<number>('count');
    const count = await files();
    await errorCode(send({}, asPerson(sam, { tools: { ...TOOLS, sendEmail } })));
    expect([await files(), (await call('list_signings', { clusterId }))[0].status]).toEqual([
      count,
      'taken_back',
    ]);
  });

  it('ends with the owner’s own pages, everyone’s signatures, and how it was signed', async () => {
    // #given
    const { send, call, sign, signed, dana, lee } = await setUp();
    const { id: signingId } = await send();
    const sent = await bytesOf((await call('get_signing', { signingId })).own.fileId);
    // #when
    await sign(dana, 'Dana Ruiz', [[10, 150, 300, 40, 600, 200, 900, 120]]);
    await sign(lee, 'Lee Park');
    const { signers } = await call('get_signing', { signingId });
    await call('sign_paper', { signingId, signerId: signers[2].id, ...signed('Sam Rivera') });
    // #then
    const { status, fileId, own } = await call('get_signing', { signingId });
    const pdf = await bytesOf(fileId);
    const drawn = (await linesIn(pdf)) - (await linesIn(sent));
    const pages = (await PDFDocument.load(pdf)).getPageCount();
    expect([status, pages > 3, drawn > 3, own]).toEqual(['done', true, true, null]);
  });

  it('stays the same when the owner changes their paper later', async () => {
    const { send, call, ownPaperId, base, linkOf, dana } = await setUp();
    await send();
    await call('delete_own_paper', { ownPaperId });
    const pdf = await new Response(await readSentPaper(base, linkOf(dana))).arrayBuffer();
    expect((await checkPdf(new Uint8Array(pdf))).pages).toBe(2);
  });
});
