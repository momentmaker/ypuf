import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { EmailMessage } from '../src/server/context.ts';
import { AppError } from '../src/server/errors.ts';
import {
  declineByLink,
  finishWhatIsSigned,
  loadSigning,
  readPaperToSign,
  sendLink,
  signByLink,
} from '../src/server/signing.ts';
import { remindWhoHasNotSigned } from '../src/server/signing-reminders.ts';
import { CONSENT_VERSION, isTurnOf, openPlaces, signersOf } from '../src/shared/signing.ts';
import { newPhone } from './phone.ts';
import {
  addMember,
  asAgent,
  asPerson,
  contextFor,
  createUser,
  errorCode,
  leaseInput,
  NOW,
  propertyInput,
  pushed,
  sentEmails,
} from './support.ts';

const DAY = 24 * 60 * 60 * 1000;
const WAVE = [[10, 150, 300, 40, 600, 200, 900, 120]];
const ORIGIN = { ip: '203.0.113.9', browser: 'A phone' };
const signature = (name: string, strokes: number[][] | null = WAVE) => ({
  name,
  strokes,
  consentVersion: CONSENT_VERSION,
});

/** Like the real one, which has no Chinese letters. */
async function onlyLatin(...paper: unknown[]): Promise<Uint8Array> {
  const words = JSON.stringify(paper);
  if (/\p{Script=Han}/u.test(words)) throw new AppError('invalid_input', 'The PDF can’t show these letters.');
  return new TextEncoder().encode(`%PDF-1.7 ${words}`);
}

/** Two tenants with a lease that ends, and everything a renewal asks for. */
async function setUp({ now = NOW, tools = {} }: { now?: Date; tools?: object } = {}) {
  const sam = await createUser();
  const { clusterId } = sam;
  const call = asPerson(sam, { now, tools });
  const { id: propertyId } = await call('create_property', propertyInput(clusterId));
  const people = ['dana', 'lee'].map((name) => `${name}-${crypto.randomUUID().slice(0, 8)}@example.com`);
  const [dana = '', lee = ''] = people;
  const tenants = [
    { name: 'Dana Ruiz', email: dana },
    { name: 'Lee Park', email: lee },
  ];
  const lease = leaseInput(propertyId, { startsOn: '2026-02-01', endsOn: '2027-01-31', tenants });
  const { id: leaseId } = await call('create_lease', lease);
  await call('agree_to_papers', { version: '2026-12-25' });
  const input = {
    clusterId,
    paper: 'renewal',
    leaseId,
    answers: { startsOn: '2027-02-01', endsOn: '2028-01-31', rent: '1950', signBy: '' },
    emails: { 'Dana Ruiz': dana, 'Lee Park': lee },
  };
  const send = (more = {}, as = call) => as('send_for_signing', { ...input, ...more });
  const mailTo = (to: string) => sentEmails.filter((email) => email.to === to);
  const linkOf = (to: string) => /\/sign\/([\w-]+)/.exec(mailTo(to).at(-1)?.text ?? '')?.[1] ?? '';
  const { actor: _, ...plain } = contextFor({ userId: '', agentName: null, canWrite: false }, now);
  const base = { ...plain, ...tools };
  const sign = (to: string, name: string) => signByLink(base, linkOf(to), signature(name), ORIGIN);
  const signAsOwner = async (signingId: string) => {
    const { signers } = await call('get_signing', { signingId });
    const { id: signerId } = signers.find(({ role }: { role: string }) => role === 'Landlord');
    return call('sign_paper', { signingId, signerId, ...signature('Sam') });
  };
  const detail = (signingId: string) => call('get_signing', { signingId });
  return {
    sam,
    call,
    clusterId,
    propertyId,
    leaseId,
    dana,
    lee,
    send,
    mailTo,
    linkOf,
    base,
    sign,
    signAsOwner,
    detail,
  };
}

type All = Awaited<ReturnType<typeof setUp>>;

describe('who signs when', () => {
  const signer = (role: 'Tenant' | 'Landlord', signedAt: string | null = null) => ({ role, signedAt });

  it('lets tenants sign in any order, and landlords after all of them', () => {
    const [dana, lee, sam] = [signer('Tenant', 'now'), signer('Tenant'), signer('Landlord')];
    expect([
      isTurnOf(lee, [dana, lee, sam]),
      isTurnOf(sam, [dana, lee, sam]),
      isTurnOf(sam, [dana, sam]),
    ]).toEqual([true, false, true]);
  });

  it('asks everyone once, however many lines have their name', () => {
    const people = [
      { name: 'Dana Ruiz', role: 'Tenant' },
      { name: 'Sam', role: 'Landlord' },
    ];
    const lines = { kind: 'signatures' as const, people };
    expect(signersOf({ title: 'Lease', blocks: [lines, lines] })).toEqual(people);
  });

  it('counts every kind of empty place', () => {
    const open = openPlaces({
      title: 'Lease',
      blocks: [
        { kind: 'text', text: 'Rent is $______________ a month.' },
        { kind: 'facts', rows: [['Address', '']] },
        { kind: 'boxes', items: [{ text: 'No pets', isTicked: false }] },
        { kind: 'room', lines: 2 },
        { kind: 'signatures', people: [{ name: '', role: 'Tenant' }] },
        {
          kind: 'list',
          items: ['$______________ more deposit.', 'A fee of $______________.', 'Picks up after the pet.'],
        },
        { kind: 'boxes', items: [{ text: 'These reports: ______________', isTicked: true }] },
        { kind: 'text', text: 'The home (   ) is or (   ) is not in a floodplain.' },
        { kind: 'text', text: 'All is said. The home ( X ) is or (   ) is not in a floodplain.' },
      ],
    });
    expect(open).toBe(9);
  });
});

describe('sending a paper to sign', () => {
  it('gives each tenant a link of their own, from the owner', async () => {
    const { send, dana, lee, mailTo, linkOf, sam } = await setUp();
    await send();
    expect(linkOf(dana)).not.toBe(linkOf(lee));
    expect(mailTo(dana)).toMatchObject([
      { subject: 'Please sign: Lease renewal for 100 Test Creek Dr', fromName: 'Sam', replyTo: sam.email },
    ]);
  });

  it('only keeps a hash of each link', async () => {
    const { send, dana, linkOf } = await setUp();
    await send();
    const { results } = await env.DB.prepare('SELECT * FROM signers').all();
    expect(JSON.stringify(results)).not.toContain(linkOf(dana));
  });

  it('waits for the owner’s yes when an AI asks', async () => {
    const { send, sam, dana, mailTo } = await setUp();
    const asked = await send({}, asAgent(sam));
    expect([asked.status, mailTo(dana)]).toEqual(['needs_approval', []]);
  });

  it.each([
    ['something is still empty', { answers: { startsOn: '2027-02-01', endsOn: '', rent: '1950' } }],
    ['a tenant has no email address', { emails: {} }],
    ['the rent is zero', { answers: { startsOn: '2027-02-01', endsOn: '2028-01-31', rent: '0' } }],
    ['it ends before it starts', { answers: { startsOn: '2027-02-01', endsOn: '2027-01-15', rent: '1950' } }],
    [
      'it starts before the old one',
      { answers: { startsOn: '2026-01-01', endsOn: '2027-01-15', rent: '1950' } },
    ],
    [
      'two people have the same name',
      {
        answers: {
          startsOn: '2027-02-01',
          endsOn: '2028-01-31',
          rent: '1950',
          tenants: 'Dana Ruiz\ndana ruiz',
        },
      },
    ],
  ])('refuses when %s', async (_, more) => {
    const { send } = await setUp();
    expect(await errorCode(send(more))).toBe('invalid_input');
  });

  it('never leaves one out there when the email didn’t go', async () => {
    const sendEmail = async () => {
      throw new Error('No email today');
    };
    const { send, call, clusterId } = await setUp({ tools: { sendEmail } });
    const attempt = await errorCode(send());
    expect([attempt, (await call('list_signings', { clusterId }))[0].status]).toEqual([
      'unavailable',
      'taken_back',
    ]);
  });

  it('doesn’t go out with letters that the PDF can’t show', async () => {
    const { send } = await setUp({ tools: { drawPaper: onlyLatin } });
    const answers = {
      startsOn: '2027-02-01',
      endsOn: '2028-01-31',
      rent: '1950',
      signBy: '',
      landlord: '王小明',
    };
    expect(await errorCode(send({ answers }))).toBe('invalid_input');
  });

  it('isn’t for a lease that is renewed already', async () => {
    const { send, call, leaseId } = await setUp();
    await call('renew_lease', { leaseId, startsOn: '2027-02-01', endsOn: '2028-01-31' });
    expect(await errorCode(send())).toBe('conflict');
  });
});

describe('signing by link', () => {
  it('shows exactly what was sent, and whose turn it is', async () => {
    const { send, base, linkOf, dana } = await setUp();
    await send();
    const paper = await readPaperToSign(base, linkOf(dana));
    expect(paper).toMatchObject({
      title: 'Lease renewal',
      status: 'out',
      isMyTurn: true,
      me: { name: 'Dana Ruiz' },
    });
    expect(JSON.stringify(paper.content)).toContain('the rent is $1,950 a month');
  });

  it('changes nothing by only opening it', async () => {
    const { send, base, linkOf, dana, detail } = await setUp();
    const { id } = await send();
    await readPaperToSign(base, linkOf(dana));
    expect(
      (await detail(id)).signers.every(({ signedAt }: { signedAt: string | null }) => signedAt === null),
    ).toBe(true);
  });

  it('counts once', async () => {
    const { send, sign, dana } = await setUp();
    await send();
    await sign(dana, 'Dana Ruiz');
    expect(await errorCode(sign(dana, 'Somebody Else'))).toBe('conflict');
  });

  it.each([
    ['without a name', { ...signature('Dana'), name: ' ' }],
    ['without agreeing to sign on a screen', { name: 'Dana', strokes: WAVE }],
    ['with something that isn’t a drawing', { ...signature('Dana'), strokes: [['<svg>']] }],
  ])('isn’t possible %s', async (_, body) => {
    const { send, base, linkOf, dana } = await setUp();
    await send();
    expect(await errorCode(signByLink(base, linkOf(dana), body, ORIGIN))).toBe('invalid_input');
  });

  it('tells the owner once, when every tenant has signed', async () => {
    const { send, sign, dana, lee, sam, mailTo } = await setUp();
    await send();
    await sign(dana, 'Dana Ruiz');
    const before = mailTo(sam.email).length;
    await sign(lee, 'Lee Park');
    expect([before, mailTo(sam.email).map(({ subject }) => subject)]).toEqual([
      0,
      ['Dana and Lee signed. It’s your turn'],
    ]);
  });

  it('says no with a reason, and stops the others', async () => {
    // #given
    const { send, base, linkOf, dana, lee, sam, sign, mailTo, detail } = await setUp();
    const { id } = await send();
    // #when
    await declineByLink(base, linkOf(dana), { reason: 'We are moving to Dallas.' });
    // #then
    expect(await errorCode(sign(lee, 'Lee Park'))).toBe('conflict');
    expect([(await detail(id)).status, mailTo(sam.email)[0]?.text]).toEqual([
      'declined',
      expect.stringContaining('We are moving to Dallas.'),
    ]);
  });

  it('still works when a new link couldn’t go out', async () => {
    // #given
    const { send, sam, base, linkOf, dana, detail } = await setUp();
    const { id: signingId } = await send();
    const { id: signerId } = (await detail(signingId)).signers[0];
    const sendEmail = async () => {
      throw new Error('No email today');
    };
    // #when
    const input = { signingId, signerId, email: 'else@example.com' };
    const attempt = await errorCode(
      asPerson(sam, { now: NOW, tools: { sendEmail } })('send_signing_again', input),
    );
    // #then
    const { me } = await readPaperToSign(base, linkOf(dana));
    expect([attempt, me.name, (await detail(signingId)).signers[0].email]).toEqual([
      'unavailable',
      'Dana Ruiz',
      dana,
    ]);
  });

  it('doesn’t count the times when no email went out', async () => {
    // #given
    let isDown = false;
    const sendEmail = async (message: EmailMessage) => {
      if (isDown) throw new Error('No email today');
      sentEmails.push(message);
    };
    const { send, call, detail } = await setUp({ tools: { sendEmail } });
    const { id: signingId } = await send();
    const { id: signerId } = (await detail(signingId)).signers[0];
    const again = () => errorCode(call('send_signing_again', { signingId, signerId }));
    // #when
    isDown = true;
    for (let i = 0; i < 20; i += 1) await again();
    isDown = false;
    // #then
    expect(await again()).toBe('no error');
  });

  it('keeps the newest link when two people send one at the same time', async () => {
    // #given
    const { send, call, base, linkOf, dana } = await setUp();
    const { id: signingId } = await send();
    const { signing, signers } = await loadSigning(env.DB, signingId);
    const [stale] = signers;
    if (!stale) throw new Error('Nobody signs this');
    // #when
    await call('send_signing_again', { signingId, signerId: stale.id });
    const attempt = await errorCode(sendLink(base, signing, stale));
    // #then
    const { me } = await readPaperToSign(base, linkOf(dana));
    expect([attempt, me.name]).toEqual(['conflict', 'Dana Ruiz']);
  });

  it('draws nothing for a link that nobody got', async () => {
    let drawings = 0;
    const drawPaper = async () => {
      drawings += 1;
      return new Uint8Array();
    };
    const { base } = await setUp({ tools: { drawPaper } });
    const attempt = await errorCode(signByLink(base, 'made-up', signature('Dana Ruiz'), ORIGIN));
    expect([attempt, drawings]).toEqual(['not_found', 0]);
  });

  it('can’t be sent again and again to anyone', async () => {
    const { send, call, detail } = await setUp();
    const { id: signingId } = await send();
    const { id: signerId } = (await detail(signingId)).signers[0];
    const again = (i: number) =>
      errorCode(call('send_signing_again', { signingId, signerId, email: `someone-${i}@example.com` }));
    const attempts: string[] = [];
    for (let i = 0; i < 20; i += 1) attempts.push(await again(i));
    expect([attempts[18], attempts[19]]).toEqual(['no error', 'limit_reached']);
  });

  it('is over after 30 days', async () => {
    const { send, base, linkOf, dana } = await setUp();
    await send();
    const later = { ...base, now: new Date(NOW.getTime() + 31 * DAY) };
    const { status, isMyTurn } = await readPaperToSign(later, linkOf(dana));
    const attempt = await errorCode(signByLink(later, linkOf(dana), signature('Dana Ruiz'), ORIGIN));
    expect([status, isMyTurn, attempt]).toEqual(['expired', false, 'conflict']);
  });

  it('is over when the offer is, at midnight in Texas', async () => {
    const { send, base, linkOf, dana } = await setUp({ now: new Date('2026-12-01T18:00:00Z') });
    await send({
      answers: { startsOn: '2027-02-01', endsOn: '2028-01-31', rent: '1950', signBy: '2026-12-13' },
    });
    expect((await readPaperToSign(base, linkOf(dana))).expiresAt).toBe('2026-12-14T05:59:59.999Z');
  });

  it('shows what was signed for another month, and then nothing', async () => {
    const { send, base, linkOf, dana } = await setUp();
    await send();
    const after = (days: number) => ({ ...base, now: new Date(NOW.getTime() + days * DAY) });
    const link = linkOf(dana);
    expect([
      (await readPaperToSign(after(59), link)).status,
      await errorCode(readPaperToSign(after(61), link)),
    ]).toEqual(['expired', 'not_found']);
  });

  it('asks for a name that the PDF can show, so that it can be finished', async () => {
    const { send, sign, detail, dana } = await setUp({ tools: { drawPaper: onlyLatin } });
    const { id: signingId } = await send();
    expect(await errorCode(sign(dana, '王小明'))).toBe('invalid_input');
    expect((await detail(signingId)).signers[0].signedAt).toBeNull();
  });

  it('says in the email until when, by the date in Texas', async () => {
    const { send, mailTo, dana } = await setUp({ now: new Date('2026-12-01T18:00:00Z') });
    await send({
      answers: { startsOn: '2027-02-01', endsOn: '2028-01-31', rent: '1950', signBy: '2026-12-13' },
    });
    expect(mailTo(dana)[0]?.text).toContain('It works until December 13, 2026.');
  });

  it('can’t go out with an offer that is over', async () => {
    const { send } = await setUp({ now: new Date('2026-12-14T18:00:00Z') });
    const answers = { startsOn: '2027-02-01', endsOn: '2028-01-31', rent: '1950', signBy: '2026-12-13' };
    expect(await errorCode(send({ answers }))).toBe('invalid_input');
  });

  it('shows the owner which name they typed', async () => {
    const { send, sign, dana, detail } = await setUp();
    const { id: signingId } = await send();
    await sign(dana, 'Dana R.');
    expect((await detail(signingId)).signers[0].typedName).toBe('Dana R.');
  });

  it('doesn’t work once the owner took it back', async () => {
    const { send, call, base, linkOf, dana } = await setUp();
    const { id: signingId } = await send();
    await call('take_back_signing', { signingId });
    expect(await errorCode(readPaperToSign(base, linkOf(dana)))).toBe('not_found');
  });

  it('works with a new link, and not with the one before', async () => {
    // #given
    const { send, call, base, linkOf, dana, detail } = await setUp();
    const { id: signingId } = await send();
    const old = linkOf(dana);
    // #when
    const { id: signerId } = (await detail(signingId)).signers[0];
    await call('send_signing_again', { signingId, signerId });
    // #then
    expect(await errorCode(readPaperToSign(base, old))).toBe('not_found');
    expect((await readPaperToSign(base, linkOf(dana))).me.name).toBe('Dana Ruiz');
  });
});

describe('the owner’s signature', () => {
  it('has to wait for the tenants', async () => {
    const { send, sign, signAsOwner, dana } = await setUp();
    const { id } = await send();
    await sign(dana, 'Dana Ruiz');
    expect(await errorCode(signAsOwner(id))).toBe('conflict');
  });

  it('gets asked for again when the email to another landlord didn’t go out', async () => {
    // #given
    const kate = `kate-${crypto.randomUUID().slice(0, 8)}@example.com`;
    let isDown = false;
    const sendEmail = async (message: EmailMessage) => {
      if (isDown) throw new Error('No email today');
      sentEmails.push(message);
    };
    const { send, sign, dana, lee, base, mailTo } = await setUp({ tools: { sendEmail } });
    await send({
      answers: {
        startsOn: '2027-02-01',
        endsOn: '2028-01-31',
        rent: '1950',
        signBy: '',
        landlord: 'Sam\nKate',
      },
      emails: { 'Dana Ruiz': dana, 'Lee Park': lee, Kate: kate },
    });
    await sign(dana, 'Dana Ruiz');
    isDown = true;
    await sign(lee, 'Lee Park');
    // #when
    isDown = false;
    const later = { ...base, now: new Date(NOW.getTime() + DAY / 24) };
    await finishWhatIsSigned(later);
    await finishWhatIsSigned(later);
    // #then
    expect(mailTo(kate)).toHaveLength(1);
  });

  it('is never an AI’s', async () => {
    const { send, sam, detail } = await setUp();
    const { id: signingId } = await send();
    const { id: signerId } = (await detail(signingId)).signers[2];
    const attempt = asAgent(sam)('sign_paper', { signingId, signerId, ...signature('Sam') });
    expect(await errorCode(attempt)).toBe('forbidden');
  });

  it('can’t stand in for a tenant’s', async () => {
    const { send, call, detail } = await setUp();
    const { id: signingId } = await send();
    const { id: signerId } = (await detail(signingId)).signers[0];
    expect(await errorCode(call('sign_paper', { signingId, signerId, ...signature('Dana Ruiz') }))).toBe(
      'not_found',
    );
  });

  it('lights up the home screen when it’s their turn', async () => {
    // #given
    const { send, sign, call, dana, lee } = await setUp();
    const needs = async () =>
      (await call('get_home')).homes[0].needs.map(({ title }: { title: string }) => title);
    await send();
    const before = await needs();
    // #when
    await sign(dana, 'Dana Ruiz');
    await sign(lee, 'Lee Park');
    // #then
    expect([before.includes('Your turn to sign the lease renewal'), await needs()]).toEqual([
      false,
      expect.arrayContaining(['Your turn to sign the lease renewal']),
    ]);
  });
});

describe('once everyone has signed', () => {
  const finished = async (options = {}) => {
    const all = await setUp(options);
    const { id } = await all.send();
    await all.sign(all.dana, 'Dana Ruiz');
    await all.sign(all.lee, 'Lee Park');
    await all.signAsOwner(id);
    return { ...all, id };
  };

  it('finds its signed PDF again after somebody deleted it and put it back', async () => {
    // #given
    const { call, clusterId, id, detail } = await finished();
    const { fileId } = await detail(id);
    await call('delete_file', { fileId });
    const meanwhile = (await detail(id)).fileId;

    // #when
    await call('put_back_files', { clusterId, fileIds: [fileId] });

    // #then
    expect([meanwhile, (await detail(id)).fileId]).toEqual([null, fileId]);
  });

  it('keeps the signed PDF with the property', async () => {
    const { call, clusterId, id, detail } = await finished();
    const { status, fileId } = await detail(id);
    const files = await call('list_files', { clusterId });
    expect([status, files]).toEqual([
      'done',
      [
        expect.objectContaining({
          id: fileId,
          kind: 'document',
          name: 'Lease renewal, 100 Test Creek Dr, signed 2026-12-23.pdf',
        }),
      ],
    ]);
  });

  it('has every signature in it, and how each was made', async () => {
    const { id, detail } = await finished();
    const file = await env.FILES.get((await detail(id)).fileId);
    const words = (await file?.text()) ?? '';
    expect(words).toContain('How this was signed');
    expect(words).toContain('203.0.113.9');
    expect(words.match(/"strokes":\[\[10,150/g)).toHaveLength(3);
  });

  it('sends everyone the PDF itself, because the law wants the tenants to have it', async () => {
    const { dana, lee, sam, mailTo } = await finished();
    const attached = [dana, lee, sam.email].map((to) => mailTo(to).at(-1)?.attachments?.[0]?.type);
    expect(attached).toEqual(['application/pdf', 'application/pdf', 'application/pdf']);
  });

  it('sends the owner’s own copy from ypuf, and not from the owner', async () => {
    const { dana, sam, mailTo } = await finished();
    const senders = [dana, sam.email].map((to) => {
      const { fromName, replyTo } = mailTo(to).at(-1) ?? {};
      return { fromName, replyTo };
    });
    expect(senders).toEqual([
      { fromName: 'Sam', replyTo: sam.email },
      { fromName: undefined, replyTo: undefined },
    ]);
  });

  it('starts the new term in the records', async () => {
    const { call, clusterId } = await finished();
    const leases = await call('list_leases', { clusterId, today: '2027-02-02' });
    expect(leases).toContainEqual(
      expect.objectContaining({ startsOn: '2027-02-01', endsOn: '2028-01-31', rent: '1950.00' }),
    );
  });

  it('leaves a lease alone that somebody renewed by hand in the meantime', async () => {
    // #given
    const { send, sign, signAsOwner, call, dana, lee, leaseId, detail, clusterId } = await setUp();
    const { id } = await send();
    await call('renew_lease', { leaseId, startsOn: '2027-02-01', endsOn: '2027-07-31', rent: '2000.00' });
    // #when
    await sign(dana, 'Dana Ruiz');
    await sign(lee, 'Lee Park');
    await signAsOwner(id);
    // #then
    const leases = await call('list_leases', { clusterId, today: '2027-02-02' });
    expect([(await detail(id)).status, leases.map(({ rent }: { rent: string }) => rent)]).toEqual([
      'done',
      expect.not.arrayContaining(['1950.00']),
    ]);
  });

  /** Everyone signed, and then something went wrong. */
  const stuck = async () => {
    const ink = { isOut: false };
    const drawPaper = async (_: unknown, signatures: unknown[]) => {
      if (ink.isOut && signatures.length > 0) throw new Error('No ink');
      return new TextEncoder().encode('%PDF-1.7');
    };
    const all = await setUp({ tools: { drawPaper } });
    const { id } = await all.send();
    await all.sign(all.dana, 'Dana Ruiz');
    await all.sign(all.lee, 'Lee Park');
    ink.isOut = true;
    await all.signAsOwner(id).catch(() => {});
    return { ...all, id, ink };
  };

  it('tries again later when the PDF couldn’t be drawn', async () => {
    const { detail, id, ink, base } = await stuck();
    const before = await detail(id);
    ink.isOut = false;
    await finishWhatIsSigned(base);
    expect([before.status, before.signers[2].signedAt !== null, (await detail(id)).status]).toEqual([
      'out',
      true,
      'done',
    ]);
  });

  it('still counts as signed in time when the PDF isn’t ready by the deadline', async () => {
    const { sam, dana, linkOf, base } = await stuck();
    const now = new Date(NOW.getTime() + 31 * DAY);
    const { homes } = await asPerson(sam, { now })('get_home');
    const titles = homes[0].needs.map(({ title }: { title: string }) => title);
    expect([(await readPaperToSign({ ...base, now }, linkOf(dana))).status, titles]).toEqual([
      'out',
      expect.not.arrayContaining(['Not everyone signed the lease renewal in time']),
    ]);
  });

  it('can’t be taken back while the PDF isn’t ready, either', async () => {
    const { call, id } = await stuck();
    expect(await errorCode(call('take_back_signing', { signingId: id }))).toBe('conflict');
  });

  it('has the day in Texas in its name', async () => {
    const { detail, id, call, clusterId } = await finished({ now: new Date('2026-12-24T02:00:00Z') });
    const { fileId } = await detail(id);
    const files = await call('list_files', { clusterId });
    expect(files.find((file: { id: string }) => file.id === fileId).name).toContain('signed 2026-12-23');
  });

  it('sends a copy later to whoever didn’t get one, and only to them', async () => {
    // #given
    const down = new Set<string>();
    const sendEmail = async (message: EmailMessage) => {
      if (down.has(String(message.to)) && message.attachments) throw new Error('No email today');
      sentEmails.push(message);
    };
    const { send, sign, signAsOwner, dana, lee, base, mailTo } = await setUp({ tools: { sendEmail } });
    const { id } = await send();
    await sign(dana, 'Dana Ruiz');
    await sign(lee, 'Lee Park');
    down.add(lee);
    await signAsOwner(id);
    const copies = () => [dana, lee].map((to) => mailTo(to).filter(({ attachments }) => attachments).length);
    const before = copies();
    // #when
    down.clear();
    await finishWhatIsSigned(base);
    await finishWhatIsSigned(base);
    // #then
    expect([before, copies()]).toEqual([
      [1, 0],
      [1, 1],
    ]);
  });

  it('tells the owner when the new term didn’t fit into the records', async () => {
    // #given
    const { send, sign, signAsOwner, call, dana, lee, leaseId, sam, mailTo } = await setUp();
    const { id } = await send();
    await call('update_lease', { leaseId, startsOn: '2027-02-15', endsOn: '2027-12-31' });
    // #when
    await sign(dana, 'Dana Ruiz');
    await sign(lee, 'Lee Park');
    await signAsOwner(id);
    // #then
    expect(mailTo(sam.email).map(({ subject }) => subject)).toContain(
      'The new term isn’t in your records yet',
    );
  });

  it('tells the owner when somebody renewed it by hand with other terms', async () => {
    const { send, sign, signAsOwner, call, dana, lee, leaseId, sam, mailTo } = await setUp();
    const { id } = await send();
    await call('renew_lease', { leaseId, startsOn: '2027-02-01', endsOn: '2028-01-31', rent: '2000.00' });
    await sign(dana, 'Dana Ruiz');
    await sign(lee, 'Lee Park');
    await signAsOwner(id);
    expect(mailTo(sam.email).map(({ subject }) => subject)).toContain(
      'The new term isn’t in your records yet',
    );
  });

  it('says so once, however often the PDF can’t be kept', async () => {
    // #given
    let isFull = true;
    const files = {
      get: (key: string) => env.FILES.get(key),
      delete: (key: string) => env.FILES.delete(key),
      put: async (key: string, bytes: Uint8Array) => {
        if (isFull) throw new Error('No room');
        return env.FILES.put(key, bytes);
      },
    } as unknown as R2Bucket;
    const { send, sign, signAsOwner, call, dana, lee, leaseId, sam, mailTo, base } = await setUp({
      tools: { files },
    });
    const { id } = await send();
    await call('update_lease', { leaseId, startsOn: '2027-02-15', endsOn: '2027-12-31' });
    await sign(dana, 'Dana Ruiz');
    await sign(lee, 'Lee Park');
    // #when
    await signAsOwner(id).catch(() => {});
    await finishWhatIsSigned(base);
    isFull = false;
    await finishWhatIsSigned(base);
    // #then
    const told = mailTo(sam.email).filter(({ subject }) => subject.startsWith('The new term'));
    expect(told).toHaveLength(1);
  });

  it('goes on with another manager when whoever sent it is gone', async () => {
    // #given
    const { send, sign, sam, clusterId, dana, lee, detail, mailTo } = await setUp();
    const { id: signingId } = await send();
    const ana = await createUser();
    await addMember(clusterId, ana, 'manager');
    await env.DB.prepare('DELETE FROM memberships WHERE cluster_id = ? AND user_id = ?')
      .bind(clusterId, sam.id)
      .run();
    // #when
    await sign(dana, 'Dana Ruiz');
    await sign(lee, 'Lee Park');
    const { signers } = await asPerson(ana)('get_signing', { signingId });
    await asPerson(ana)('sign_paper', { signingId, signerId: signers[2].id, ...signature('Ana') });
    // #then
    await expect(detail(signingId)).rejects.toThrow();
    const { status } = await asPerson(ana)('get_signing', { signingId });
    const attached = (to: string) => mailTo(to).some(({ attachments }) => attachments);
    expect([status, attached(ana.email), mailTo(sam.email)]).toEqual(['done', true, []]);
  });

  it('can’t be taken back', async () => {
    const { call, id } = await finished();
    expect(await errorCode(call('take_back_signing', { signingId: id }))).toBe('conflict');
  });
});

describe('the phone of whoever sent it', () => {
  async function withPhone(tools = {}) {
    const all = await setUp({ tools });
    const phone = await newPhone();
    await all.call('turn_on_notifications', phone.input);
    const { id } = await all.send();
    const news = async () =>
      (await phone.messages(pushed)).slice(1).map(({ notification: { title, body, navigate } }) => ({
        title,
        body,
        path: new URL(navigate).pathname,
      }));
    return { ...all, id, news, path: `/signings/${id}` };
  }
  const PLACE = '100 Test Creek Dr';

  it('says so once it’s their turn, and not before', async () => {
    // #given
    const { dana, lee, sign, news, path } = await withPhone();

    // #when
    await sign(dana, 'Dana Ruiz');
    const early = await news();
    await sign(lee, 'Lee Park');

    // #then
    const turn = { title: 'Dana and Lee signed. It’s your turn', body: `Lease renewal, ${PLACE}`, path };
    expect([early, await news()]).toEqual([[], [turn]]);
  });

  it('says who said no', async () => {
    const { dana, base, linkOf, news, path } = await withPhone();
    await declineByLink(base, linkOf(dana), { reason: 'Too much' });
    const no = { title: 'Dana Ruiz didn’t sign', body: `Lease renewal, ${PLACE}`, path };
    expect(await news()).toEqual([no]);
  });

  it('never holds up the email, because nothing sends that again', async () => {
    // #given
    const emailsBefore: number[] = [];
    let isHello = true;
    const sendToPushService = async () => {
      if (!isHello) emailsBefore.push(all.mailTo(all.sam.email).length);
      isHello = false;
      return new Response(null, { status: 201 });
    };
    const all = await withPhone({ sendToPushService });

    // #when
    await declineByLink(all.base, all.linkOf(all.dana), { reason: '' });

    // #then
    expect(emailsBefore).toEqual([1]);
  });

  it('says when somebody else’s signature was the last one', async () => {
    // #given
    const { clusterId, dana, lee, sign, detail, id, news, path } = await withPhone();
    const helper = await createUser('Helper');
    await addMember(clusterId, helper, 'manager');
    await sign(dana, 'Dana Ruiz');
    await sign(lee, 'Lee Park');
    const { signers } = await detail(id);
    const { id: signerId } = signers.find(({ role }: { role: string }) => role === 'Landlord');

    // #when
    await asPerson(helper)('sign_paper', { signingId: id, signerId, ...signature('Sam') });

    // #then
    const all = { title: 'Signed by everyone', body: `Lease renewal, ${PLACE}`, path };
    expect((await news()).slice(1)).toEqual([all]);
  });

  it('says that everybody signed even when the copies have to wait', async () => {
    // #given
    const { clusterId, dana, lee, sign, detail, id, news, base } = await withPhone();
    const helper = await createUser('Helper');
    await addMember(clusterId, helper, 'manager');
    await sign(dana, 'Dana Ruiz');
    await sign(lee, 'Lee Park');
    const { signers } = await detail(id);
    const { id: signerId } = signers.find(({ role }: { role: string }) => role === 'Landlord');
    const files = {
      put: base.files.put.bind(base.files),
      get: async () => {
        throw new Error('The files are away');
      },
    } as unknown as R2Bucket;

    // #when
    const signed = asPerson(helper, { tools: { files } })('sign_paper', {
      signingId: id,
      signerId,
      ...signature('Sam'),
    });

    // #then
    await expect(signed).rejects.toThrow('The files are away');
    expect((await news()).map(({ title }) => title)).toContain('Signed by everyone');
  });

  it('stays quiet when their own signature was the last one', async () => {
    const { dana, lee, sign, signAsOwner, id, news } = await withPhone();
    await sign(dana, 'Dana Ruiz');
    await sign(lee, 'Lee Park');
    await signAsOwner(id);
    expect(await news()).toHaveLength(1);
  });
});

describe('a reminder', () => {
  // Each hour takes only some, and the papers of other tests would be among them.
  beforeEach(() => env.DB.prepare("UPDATE signings SET status = 'taken_back' WHERE status = 'out'").run());

  const daysOn = (days: number) => new Date(NOW.getTime() + days * DAY);
  const reminders = (emails: EmailMessage[]) =>
    emails.filter(({ subject }) => subject.startsWith('A reminder'));

  it('goes out once, after three days', async () => {
    // #given
    const { send, base, mailTo, dana } = await setUp();
    await send();
    const counts: number[] = [];
    // #when
    for (const days of [2.9, 3, 3.1, 8]) {
      await remindWhoHasNotSigned({ ...base, now: daysOn(days) });
      counts.push(reminders(mailTo(dana)).length);
    }
    // #then
    expect(counts).toEqual([0, 1, 1, 1]);
  });

  it('only goes to whoever hasn’t signed', async () => {
    const { send, sign, base, mailTo, dana, lee } = await setUp();
    await send();
    await sign(dana, 'Dana Ruiz');
    await remindWhoHasNotSigned({ ...base, now: daysOn(3) });
    expect([dana, lee].map((to) => reminders(mailTo(to)).length)).toEqual([0, 1]);
  });

  it('says when the paper came, and until when it works', async () => {
    const { send, base, mailTo, dana } = await setUp();
    await send();
    await remindWhoHasNotSigned({ ...base, now: daysOn(3) });
    const [email] = reminders(mailTo(dana));
    expect(email?.text).toMatch(/Hi Dana,[\s\S]*December 23[\s\S]*January 22, 2027/);
  });

  it('waits for the morning', async () => {
    const { send, base, mailTo, dana } = await setUp();
    await send();
    await remindWhoHasNotSigned({ ...base, now: new Date('2026-12-28T08:00:00Z') });
    expect(reminders(mailTo(dana))).toEqual([]);
  });

  it('leaves the first link working next to its own', async () => {
    // #given
    const { send, base, linkOf, dana } = await setUp();
    await send();
    const first = linkOf(dana);
    // #when
    await remindWhoHasNotSigned({ ...base, now: daysOn(3) });
    const second = linkOf(dana);
    // #then
    const papers = await Promise.all([first, second].map((link) => readPaperToSign(base, link)));
    expect([first === second, papers.map(({ me }) => me.name)]).toEqual([false, ['Dana Ruiz', 'Dana Ruiz']]);
  });

  it('can be signed from, and then nobody can sign from the first link', async () => {
    const { send, base, linkOf, sign, dana, detail } = await setUp();
    const { id } = await send();
    const first = linkOf(dana);
    await remindWhoHasNotSigned({ ...base, now: daysOn(3) });
    await sign(dana, 'Dana Ruiz');
    const again = signByLink(base, first, signature('Dana Ruiz'), ORIGIN);
    expect([await errorCode(again), (await detail(id)).signers[0].signedAt !== null]).toEqual([
      'conflict',
      true,
    ]);
  });

  it('stops working with the first link when the paper goes to another address', async () => {
    // #given
    const { send, base, linkOf, call, detail, dana } = await setUp();
    const { id: signingId } = await send();
    const first = linkOf(dana);
    await remindWhoHasNotSigned({ ...base, now: daysOn(3) });
    const second = linkOf(dana);
    // #when
    const { id: signerId } = (await detail(signingId)).signers[0];
    await call('send_signing_again', { signingId, signerId, email: `new-${dana}` });
    // #then
    const read = (link: string) => errorCode(readPaperToSign(base, link));
    expect([await read(first), await read(second)]).toEqual(['not_found', 'not_found']);
  });

  it('goes to a new address once, too, three days after the paper did', async () => {
    // #given
    const { sam, send, base, mailTo, detail, dana } = await setUp();
    const { id: signingId } = await send();
    await remindWhoHasNotSigned({ ...base, now: daysOn(3) });
    const { id: signerId } = (await detail(signingId)).signers[0];
    const email = `new-${dana}`;
    await asPerson(sam, { now: daysOn(4) })('send_signing_again', { signingId, signerId, email });
    // #when
    await remindWhoHasNotSigned({ ...base, now: daysOn(6) });
    const early = reminders(mailTo(email)).length;
    await remindWhoHasNotSigned({ ...base, now: daysOn(7) });
    // #then
    expect([early, reminders(mailTo(email)).length]).toEqual([0, 1]);
  });

  it('doesn’t come twice when the paper goes out again to the same address', async () => {
    const { sam, send, base, mailTo, detail, dana } = await setUp();
    const { id: signingId } = await send();
    await remindWhoHasNotSigned({ ...base, now: daysOn(3) });
    const { id: signerId } = (await detail(signingId)).signers[0];
    await asPerson(sam, { now: daysOn(4) })('send_signing_again', { signingId, signerId });
    await remindWhoHasNotSigned({ ...base, now: daysOn(8) });
    expect(reminders(mailTo(dana))).toHaveLength(1);
  });

  it.each([
    ['somebody said no', async ({ base, linkOf, lee }: All) => declineByLink(base, linkOf(lee), {})],
    [
      'it was taken back',
      async ({ call }: All, signingId: string) => call('take_back_signing', { signingId }),
    ],
  ])('never comes after %s', async (_, end) => {
    const all = await setUp();
    const { id } = await all.send();
    await end(all, id);
    await remindWhoHasNotSigned({ ...all.base, now: daysOn(3) });
    expect(reminders(all.mailTo(all.dana))).toEqual([]);
  });

  it('stops when the paper is taken back while others get theirs', async () => {
    // #given
    let takeBack = async () => {};
    const sendEmail = async (message: EmailMessage) => {
      sentEmails.push(message);
      if (message.subject.startsWith('A reminder')) await takeBack();
    };
    const { send, call, base, mailTo, dana, lee } = await setUp({ tools: { sendEmail } });
    const { id: signingId } = await send();
    takeBack = async () => {
      takeBack = async () => {};
      await call('take_back_signing', { signingId });
    };
    // #when
    await remindWhoHasNotSigned({ ...base, now: daysOn(3) });
    // #then
    expect(reminders([...mailTo(dana), ...mailTo(lee)])).toHaveLength(1);
  });

  it('never comes after the last day', async () => {
    const { send, base, mailTo, dana } = await setUp();
    await send({
      answers: { startsOn: '2027-02-01', endsOn: '2028-01-31', rent: '1950', signBy: '2026-12-25' },
    });
    await remindWhoHasNotSigned({ ...base, now: daysOn(3) });
    expect(reminders(mailTo(dana))).toEqual([]);
  });

  it('is on the paper’s page and in the log, as something that ypuf did', async () => {
    // #given
    const { send, sign, base, detail, call, clusterId, lee } = await setUp();
    const { id } = await send();
    await sign(lee, 'Lee Park');
    // #when
    await remindWhoHasNotSigned({ ...base, now: daysOn(3) });
    // #then
    const { signers } = await detail(id);
    const [last] = await call('list_activity', { clusterId });
    expect([signers.map(({ remindedAt }: { remindedAt: string | null }) => remindedAt), last]).toEqual([
      [daysOn(3).toISOString(), null, null],
      expect.objectContaining({ agent: 'ypuf', summary: 'Remind Dana Ruiz to sign the lease renewal' }),
    ]);
  });

  it('is tried again an hour later when the email doesn’t go out, and isn’t in the log until then', async () => {
    // #given
    let isDown = false;
    const sendEmail = async (message: EmailMessage) => {
      if (isDown) throw new Error('No email today');
      sentEmails.push(message);
    };
    const { send, sign, base, mailTo, call, clusterId, dana, lee } = await setUp({ tools: { sendEmail } });
    await send();
    await sign(lee, 'Lee Park');
    const logged = async () =>
      (await call('list_activity', { clusterId })).filter(({ summary }: { summary: string }) =>
        summary.startsWith('Remind'),
      ).length;
    // #when
    isDown = true;
    await remindWhoHasNotSigned({ ...base, now: daysOn(3) });
    const before = [reminders(mailTo(dana)).length, await logged()];
    isDown = false;
    await remindWhoHasNotSigned({ ...base, now: daysOn(3 + 1 / 24) });
    // #then
    expect([before, [reminders(mailTo(dana)).length, await logged()]]).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });

  it('keeps its line in the log when a later one to another address doesn’t go out', async () => {
    // #given
    let isDown = false;
    const sendEmail = async (message: EmailMessage) => {
      if (isDown) throw new Error('No email today');
      sentEmails.push(message);
    };
    const { sam, send, sign, base, detail, call, clusterId, dana, lee } = await setUp({
      tools: { sendEmail },
    });
    const { id: signingId } = await send();
    await sign(lee, 'Lee Park');
    await remindWhoHasNotSigned({ ...base, now: daysOn(3) });
    const { id: signerId } = (await detail(signingId)).signers[0];
    const email = `new-${dana}`;
    await asPerson(sam, { now: daysOn(4) })('send_signing_again', { signingId, signerId, email });
    // #when
    isDown = true;
    await remindWhoHasNotSigned({ ...base, now: daysOn(7) });
    // #then
    const log = await call('list_activity', { clusterId });
    const reminded = log.filter(({ summary }: { summary: string }) => summary.startsWith('Remind'));
    expect(reminded).toHaveLength(1);
  });

  it('goes to another landlord three days after the tenants are done', async () => {
    // #given
    const kate = `kate-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const { send, dana, lee, linkOf, base, mailTo } = await setUp();
    await send({
      answers: {
        startsOn: '2027-02-01',
        endsOn: '2028-01-31',
        rent: '1950',
        signBy: '',
        landlord: 'Sam\nKate',
      },
      emails: { 'Dana Ruiz': dana, 'Lee Park': lee, Kate: kate },
    });
    const later = { ...base, now: daysOn(2) };
    await signByLink(later, linkOf(dana), signature('Dana Ruiz'), ORIGIN);
    await signByLink(later, linkOf(lee), signature('Lee Park'), ORIGIN);
    // #when
    await remindWhoHasNotSigned({ ...base, now: daysOn(4) });
    const early = reminders(mailTo(kate)).length;
    await remindWhoHasNotSigned({ ...base, now: daysOn(5) });
    // #then
    expect([early, reminders(mailTo(kate)).length]).toEqual([0, 1]);
  });

  it('never goes out from a demo', async () => {
    const { send, base, detail } = await setUp();
    const { id } = await send();
    const settings = { ...base.settings, isDemo: true };
    await remindWhoHasNotSigned({ ...base, settings, now: daysOn(3) });
    expect((await detail(id)).signers[0].remindedAt).toBeNull();
  });
});

describe('a paper that still isn’t signed after the reminder', () => {
  const needsOn = async (days: number, who: 'nobody' | 'lee') => {
    const { sam, send, sign, lee } = await setUp();
    await send();
    if (who === 'lee') await sign(lee, 'Lee Park');
    const now = new Date(NOW.getTime() + days * DAY);
    const { homes } = await asPerson(sam, { now })('get_home');
    return homes[0].needs
      .map(({ title }: { title: string }) => title)
      .filter((title: string) => title.includes('signed'));
  };

  it.each([
    [4.9, 'nobody', []],
    [5, 'nobody', ['Dana Ruiz and Lee Park haven’t signed the lease renewal yet']],
    [5, 'lee', ['Dana Ruiz hasn’t signed the lease renewal yet']],
  ] as const)('is on the home screen after %s days when %s signed: %j', async (days, who, titles) => {
    expect(await needsOn(days, who)).toEqual(titles);
  });
});
