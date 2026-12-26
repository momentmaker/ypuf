import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { finishWhatIsSigned, readPaperToSign, signByLink } from '../src/server/signing.ts';
import { remindWhoHasNotSigned } from '../src/server/signing-reminders.ts';
import { bookletFor, bookletPath, LEAD_BOOKLET } from '../src/shared/lead.ts';
import { answersFor, questionsFor } from '../src/shared/papers/index.ts';
import type { Answers, PaperFacts, Question } from '../src/shared/papers/paper.ts';
import type { LeaseDetail } from '../src/shared/records.ts';
import { CONSENT_VERSION } from '../src/shared/signing.ts';
import {
  asAgent,
  asPerson,
  contextFor,
  createUser,
  errorCode,
  leaseInput,
  NOW,
  propertyInput,
  sendFile,
  sentEmails,
} from './support.ts';

const booklets = import.meta.glob('../public/lead/*.pdf', { query: '?url' });
const DAY = 24 * 60 * 60 * 1000;
const PDF = new TextEncoder().encode('%PDF-1.7 a lease');

function answerTo({ type, options }: Question): string {
  if (type === 'choice') return options?.find(({ id }) => id !== '')?.id ?? '';
  if (type === 'date') return '2027-01-05';
  return type === 'amount' || type === 'number' ? '1' : 'Something';
}

/** Something in every place that is still empty, also where an answer asks for more. */
function fillIn(facts: PaperFacts): Answers {
  const typed: Record<string, string> = { emailCounts: 'no' };
  for (let round = 0; round < 3; round += 1) {
    const known = answersFor('lease', facts, typed);
    for (const question of questionsFor('lease', facts, typed)) {
      if (!known[question.id]) typed[question.id] = answerTo(question);
    }
  }
  return typed;
}

/** New tenants for a home from a certain year, with a lease to sign. */
async function setUp({ yearBuilt = 1950, tools = {} }: { yearBuilt?: number | null; tools?: object } = {}) {
  const sam = await createUser('Sam Rivera');
  const { clusterId } = sam;
  const call = asPerson(sam, { tools });
  const { id: propertyId } = await call('create_property', propertyInput(clusterId, { yearBuilt }));
  const dana = `dana-${crypto.randomUUID().slice(0, 8)}@example.com`;
  const { id: leaseId } = await call(
    'create_lease',
    leaseInput(propertyId, {
      startsOn: '2027-01-05',
      endsOn: '2028-01-04',
      tenants: [{ name: 'Dana Ruiz', email: dana }],
    }),
  );
  await call('agree_to_papers', { version: '2026-12-25' });
  const { facts } = await call('write_paper', { clusterId, paper: 'lease', leaseId });
  const input = {
    clusterId,
    paper: 'lease',
    leaseId,
    answers: fillIn(facts),
    emails: { 'Dana Ruiz': dana },
  };
  const { actor: _, ...plain } = contextFor({ userId: '', agentName: null, canWrite: false });
  const base = { ...plain, ...tools };
  const mail = () => sentEmails.filter(({ to }) => to === dana);
  const link = () => /\/sign\/([\w-]+)/.exec(mail().at(-1)?.text ?? '')?.[1] ?? '';
  const sign = (more = {}) =>
    signByLink(
      base,
      link(),
      { name: 'Dana Ruiz', strokes: null, consentVersion: CONSENT_VERSION, ...more },
      { ip: null, browser: null },
    );
  const attached = () => mail().map(({ attachments = [] }) => attachments.map(({ filename }) => filename));
  return {
    sam,
    call,
    clusterId,
    propertyId,
    leaseId,
    dana,
    input,
    base,
    mail,
    link,
    sign,
    attached,
    send: (as = call) => as('send_for_signing', input),
  };
}

const BOOKLET = 'Protect Your Family From Lead in Your Home.pdf';

describe('EPA’s booklet about lead', () => {
  it.each([
    ['lease', 'Lease', 1950, true],
    ['lease', 'Lease', null, true],
    ['lease', 'Lease', 1978, false],
    ['own', 'NAA lease', 1950, true],
    ['own', 'House rules', 1950, false],
    ['own', 'Lease renewal', 1950, false],
    ['renewal', 'Lease renewal', 1950, false],
    ['pets', 'Pet agreement', 1950, false],
    ['walk', 'Move-in condition', 1950, false],
  ] as const)('goes with %s “%s” for a home from %s: %s', (paper, title, yearBuilt, goes) => {
    expect(bookletFor({ paper, title }, { yearBuilt })).toBe(goes ? LEAD_BOOKLET : null);
  });

  it('is on the website', () => {
    expect(Object.keys(booklets)).toContain(`../public${bookletPath(LEAD_BOOKLET)}`);
  });

  it('comes with the email that asks for the signature', async () => {
    const { send, attached, mail } = await setUp();
    await send();
    expect([attached(), mail()[0]?.text.includes('Protect Your Family From Lead in Your Home')]).toEqual([
      [[BOOKLET]],
      true,
    ]);
  });

  it('stays away from the lease of a newer home', async () => {
    const { send, attached, mail, base, link } = await setUp({ yearBuilt: 1999 });
    await send();
    const { booklet } = await readPaperToSign(base, link());
    expect([attached(), mail()[0]?.text.includes('Lead in Your Home'), booklet]).toEqual([[[]], false, null]);
  });

  it('comes along again when the lease goes to another address, and not with a reminder', async () => {
    // #given
    const { send, call, base, attached, dana } = await setUp();
    const { id: signingId } = await send();
    const { signers } = await call('get_signing', { signingId });
    await call('send_signing_again', { signingId, signerId: signers[0].id, email: dana });
    // #when
    await remindWhoHasNotSigned({ ...base, now: new Date(NOW.getTime() + 3 * DAY) });
    // #then
    expect(attached()).toEqual([[BOOKLET], [BOOKLET], []]);
  });

  it('has to be opened before a tenant can sign', async () => {
    // #given
    const { send, sign, base, link } = await setUp();
    await send();
    const { booklet } = await readPaperToSign(base, link());
    // #when
    const without = await errorCode(sign());
    const { me } = await sign({ hasOpenedBooklet: true });
    // #then
    expect([booklet, without, me.signedAt !== null]).toEqual([LEAD_BOOKLET, 'invalid_input', true]);
  });

  it('keeps the lease from going out when it isn’t there', async () => {
    const readBooklet = async () => {
      throw new Error('Not on the website');
    };
    const { send, mail, call, clusterId } = await setUp({ tools: { readBooklet } });
    const code = await errorCode(send());
    const [signing] = await call('list_signings', { clusterId });
    expect([code, mail(), signing.status]).toEqual(['unavailable', [], 'taken_back']);
  });

  it('is ticked off by itself on the list for new tenants', async () => {
    const { send, call, leaseId } = await setUp();
    const { id: signingId } = await send();
    const { moveIn }: LeaseDetail = await call('get_lease', { leaseId, today: '2026-12-24' });
    expect(moveIn.find(({ what }) => what === 'booklet')).toMatchObject({
      isDone: true,
      isTicked: false,
      doneOn: '2026-12-23',
      signingId,
    });
  });

  it('is on the last page of the signed PDF', async () => {
    // #given
    const { send, sign, call, base } = await setUp();
    const { id: signingId } = await send();
    await sign({ hasOpenedBooklet: true });
    const { signers } = await call('get_signing', { signingId });
    // #when
    await call('sign_paper', {
      signingId,
      signerId: signers[1].id,
      name: 'Sam Rivera',
      strokes: null,
      consentVersion: CONSENT_VERSION,
    });
    await finishWhatIsSigned(base);
    // #then
    const { fileId } = await call('get_signing', { signingId });
    const pdf = await (await env.FILES.get(fileId))?.text();
    expect(pdf).toContain(
      'EPA’s booklet “Protect Your Family From Lead in Your Home” (January 2026), opened by every tenant before signing',
    );
  });

  it('goes along with a lease of the owner’s own, too', async () => {
    // #given
    const { sam, call, clusterId, leaseId, dana, attached } = await setUp();
    const { uploadUrl } = await call('create_upload', { clusterId, kind: 'document', name: 'lease.pdf' });
    const { id: fileId } = await sendFile(uploadUrl, PDF);
    const { id: ownPaperId } = await call('add_own_paper', { clusterId, fileId, name: 'NAA lease' });
    // #when
    await asPerson(sam)('send_own_paper', { clusterId, ownPaperId, leaseId, emails: { 'Dana Ruiz': dana } });
    // #then
    expect(attached()).toEqual([[BOOKLET]]);
  });

  it('is part of what a person says yes to when an AI asks', async () => {
    const { sam, call, send } = await setUp();
    const { approvalId } = await send(asAgent(sam));
    const { toSign } = await call('get_approval', { approvalId });
    expect(toSign.booklet).toBe(LEAD_BOOKLET);
  });
});

describe('the signed lease of an older home', () => {
  const signedLease = async (yearBuilt: number) => {
    const all = await setUp({ yearBuilt });
    const { id: signingId } = await all.send();
    await all.sign({ hasOpenedBooklet: true });
    const { signers } = await all.call('get_signing', { signingId });
    await all.call('sign_paper', {
      signingId,
      signerId: signers[1].id,
      name: 'Sam Rivera',
      strokes: null,
      consentVersion: CONSENT_VERSION,
    });
    const { fileId } = await all.call('get_signing', { signingId });
    return { ...all, fileId };
  };

  it.each([
    [1950, '2030-01-05'],
    [1999, undefined],
  ])('has to stay for three years when it’s from %s', async (yearBuilt, keepUntil) => {
    const { call, fileId } = await signedLease(yearBuilt);
    const { keepUntil: until } = await call('delete_file', { fileId });
    expect(until).toBe(keepUntil);
  });

  it('can go without a word once the three years are over', async () => {
    const { sam, fileId } = await signedLease(1950);
    const later = asPerson(sam, { now: new Date('2030-01-06T18:00:00Z') });
    expect(await later('delete_file', { fileId })).toEqual({ deleted: true });
  });
});
