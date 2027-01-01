import { AsyncLocalStorage } from 'node:async_hooks';
import { type Context, Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z } from 'zod';
import { DEMO_ASK_IDS, type Site } from '../shared/demo.ts';
import { MOST_LEASE_BYTES } from '../shared/lease-reading.ts';
import type { TaxWorksheet } from '../shared/tax-time.ts';
import type { Language } from '../shared/translate.ts';
import { mayComeIn, onUserCreated } from './accounts.ts';
import { agentGuide } from './agent-guide.ts';
import { agentWithCookie, agentWithKey, SIGNED_OUT_COOKIE, signInAgent } from './agent-keys.ts';
import { AGENT_PAGE_HEADERS, signInPage, toolPage, workPage } from './agent-page.ts';
import {
  applyFor,
  finishPart,
  readMyApplication,
  readSign,
  readSignPhoto,
  takeBackApplication,
} from './applying.ts';
import { type Auth, createAuth } from './auth.ts';
import { type AppDependencies, baseContext, demoContext, type Env } from './base-context.ts';
import type { AccountContext, Actor } from './context.ts';
import { homeOf } from './demo/account.ts';
import { answerAsk } from './demo/asks.ts';
import { welcomeGuest } from './demo/guests.ts';
import { openStage } from './demo/stage.ts';
import { signInEmail } from './email.ts';
import { AppError, type ErrorCode, notFound } from './errors.ts';
import { execute } from './execute.ts';
import { exportEverything } from './export.ts';
import { FileContent, MAX_FILE_BYTES, readUpTo, receiveUpload } from './files.ts';
import { inLanguage, languageOf } from './language.ts';
import { leasePagesIn, readLeaseFor } from './lease-reading.ts';
import { downloadListingPhotos } from './listing-photos.ts';
import { handleAgentRequest, inputForAgents, isOffered } from './mcp.ts';
import type { Operation } from './operation.ts';
import { operations } from './operations/index.ts';
import { askForReminder, confirmReminder, dropReminder } from './reminders.ts';
import { fetchFileToCome, receiveFileToCome } from './restore/files.ts';
import { readSettings } from './settings.ts';
import {
  declineByLink,
  originOf,
  readPaperToSign,
  readPhotoToSign,
  readSentPaper,
  readSignedPaper,
  signByLink,
} from './signing.ts';
import { printPhoto, smallPhoto } from './small-photos.ts';
import { readSticker, readWaterPhoto, receiveReport } from './sticker.ts';
import { taxPack } from './tax-pack/pack.ts';
import { checkAddress } from './taxes/public-check.ts';
import { worksheetCsv } from './worksheet-csv.ts';
import { downloadFiles } from './zip-of-files.ts';

const MAX_SIGNATURE_BYTES = 64 * 1024;

const STATUS: Record<ErrorCode, ContentfulStatusCode> = {
  invalid_input: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  limit_reached: 403,
  too_many_tries: 429,
  unavailable: 503,
};

/** The period of the CHECKS limit in cloudflare.config.ts. */
const CHECK_PERIOD_SECONDS = 60;

/** What the sign-in library doesn't pass on, in either direction. */
interface SignInOutcome {
  problem: AppError | null;
  language: Language;
  hasLink: boolean;
}

export function createApp(dependencies: AppDependencies) {
  const app = new Hono<{ Bindings: Env }>();
  const auths = new WeakMap<Env, Auth>();
  const signInEmails = new AsyncLocalStorage<SignInOutcome>();
  /** A visit makes the sign-in last longer, and the browser has to hear about it, whatever the answer is. */
  const renewedCookies = new WeakMap<Request, string[]>();

  /**
   * Starts once for each server process. A start that failed would fail for everybody this process ever answers, so
   * it's thrown away, and the same request tries once more.
   */
  async function authFor(env: Env, isLastTry = false): Promise<Auth> {
    const auth = auths.get(env) ?? startAuth(env);
    try {
      await auth.$context;
      return auth;
    } catch (error) {
      console.error('Signing in did not start:', error instanceof Error ? error.message : 'unknown');
      if (auths.get(env) === auth) auths.delete(env);
      if (isLastTry) throw error;
      return authFor(env, true);
    }
  }

  function startAuth(env: Env): Auth {
    const auth = createAuth({
      database: env.DB,
      appUrl: env.APP_URL,
      secret: env.BETTER_AUTH_SECRET,
      onUserCreated: (userId) => onUserCreated(env.DB, userId, new Date()),
      isDemo: readSettings(env).isDemo,
      sendSignInCode: async (email, code) => {
        const outcome: SignInOutcome = signInEmails.getStore() ?? {
          problem: null,
          language: 'en',
          hasLink: true,
        };
        if (readSettings(env).isDemo) {
          outcome.problem = new AppError('forbidden', 'Nobody signs in to the demo. Just open it.');
          return;
        }
        if (!(await mayComeIn(env.DB, email.toLowerCase(), readSettings(env).people))) {
          outcome.problem = new AppError(
            'forbidden',
            'This ypuf is private. Ask its owner to invite this email address.',
          );
          return;
        }
        try {
          const { language, hasLink } = outcome;
          const message = inLanguage(language, () => signInEmail(env.APP_URL, email, code, { hasLink }));
          await dependencies.sendEmail(env, message);
        } catch (error) {
          outcome.problem = new AppError(
            'unavailable',
            "We couldn't send the email. Try again in a few minutes.",
          );
          throw error;
        }
      },
    });
    auths.set(env, auth);
    return auth;
  }

  async function signedInContext(c: Context<{ Bindings: Env }>): Promise<AccountContext> {
    const { env } = c;
    const auth = await authFor(env);
    const { response: session, headers } = await auth.api.getSession({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    if (!session) throw new AppError('unauthenticated', 'Sign in first.');
    renewedCookies.set(c.req.raw, headers.getSetCookie());
    const actor: Actor = { userId: session.user.id, agentName: null, canWrite: true };
    return { ...baseContext(env, dependencies), actor };
  }

  app.use('/api/*', async (c, next) => {
    await next();
    const cookies = renewedCookies.get(c.req.raw) ?? [];
    for (const cookie of cookies) c.res.headers.append('set-cookie', cookie);
    // A photo may stay in the browser for a while, but not together with a cookie.
    if (cookies.length > 0 || !c.res.headers.has('cache-control'))
      c.res.headers.set('cache-control', 'no-store');
  });

  app.get('/api/health', (c) => c.json({ ok: true }));

  /** Better Auth keeps it to itself when no email went out. The person would wait for a code that never comes. */
  app.post('/api/auth/email-otp/send-verification-otp', async (c) => {
    const outcome: SignInOutcome = {
      problem: null,
      language: languageOf(c.req.raw.headers),
      hasLink: c.req.query('from') !== 'icon',
    };
    const response = await signInEmails.run(outcome, async () => (await authFor(c.env)).handler(c.req.raw));
    if (outcome.problem) throw outcome.problem;
    return response;
  });

  const answerAuth = async (c: Context<{ Bindings: Env }>) => (await authFor(c.env)).handler(c.req.raw);
  app.all('/api/auth/*', answerAuth);
  app.all('/.well-known/oauth-authorization-server/*', answerAuth);
  app.all('/.well-known/oauth-protected-resource', answerAuth);
  app.all('/.well-known/oauth-protected-resource/*', answerAuth);

  app.post('/api/op/:name', async (c) => {
    refuseOtherSites(c.env, c.req.raw);
    const ctx = await signedInContext(c);
    const result = await execute(ctx, c.req.param('name'), await readJson(c.req.raw));
    return c.json(result);
  });

  app.get('/api/files/:id', async (c) => {
    const ctx = await signedInContext(c);
    const content = await execute(ctx, 'read_file', { fileId: c.req.param('id') });
    if (!(content instanceof FileContent)) throw new Error('read_file did not return a file');
    return sendFile(content);
  });

  /** For a page full of photos. Anything that can't be made smaller comes as it is. */
  async function sendSmall(
    c: Context<{ Bindings: Env }>,
    operation: 'read_file' | 'read_deleted_file',
    fileId: string,
  ): Promise<Response> {
    const ctx = await signedInContext(c);
    const readIt = async (): Promise<FileContent> => {
      const content = await execute(ctx, operation, { fileId });
      if (!(content instanceof FileContent)) throw new Error(`${operation} did not return a file`);
      return content;
    };
    const content = await readIt();
    // The demo's pictures are small already, and every visitor has their own.
    if (!content.file.contentType.startsWith('image/') || ctx.settings.isDemo) return sendFile(content);
    return sendFile((await smallPhoto(c.env, content)) ?? (await readIt()));
  }

  /** Small beside the others, or as large as in the PDF, which every browser can show. */
  async function sendPaperPhoto(
    c: Context<{ Bindings: Env }>,
    isDemo: boolean,
    read: () => Promise<FileContent>,
  ): Promise<Response> {
    const photo = await read();
    // The demo's pictures are small already.
    if (isDemo && photo.file.contentType !== 'image/heic') return sendFile(photo);
    if (c.req.query('small') !== undefined) {
      return sendFile((await smallPhoto(c.env, photo)) ?? (await read()));
    }
    const print = await printPhoto(c.env, photo.file.id);
    if (!print) return sendFile(photo);
    await photo.body.body.cancel();
    return sendJpeg(print);
  }

  app.get('/api/files/:id/small', (c) => sendSmall(c, 'read_file', c.req.param('id')));

  /** For a PDF, which can only hold some kinds of pictures. */
  app.get('/api/files/:id/print', async (c) => {
    const ctx = await signedInContext(c);
    return sendPaperPhoto(c, ctx.settings.isDemo, async () => {
      const content = await execute(ctx, 'read_file', { fileId: c.req.param('id') });
      if (!(content instanceof FileContent)) throw new Error('read_file did not return a file');
      return content;
    });
  });

  /** To see what it is before putting it back. */
  app.get('/api/deleted-files/:id', (c) => sendSmall(c, 'read_deleted_file', c.req.param('id')));

  app.get('/api/files.zip', async (c) =>
    downloadFiles(await signedInContext(c), (c.req.query('ids') ?? '').split(',').filter(Boolean)),
  );

  /** The bytes of a file whose record came back with a backup, from that backup. */
  app.put('/api/files/:id', async (c) => {
    refuseOtherSites(c.env, c.req.raw);
    const ctx = await signedInContext(c);
    const bytes = await readUpTo(c.req.raw.body, MAX_FILE_BYTES);
    return c.json(await receiveFileToCome(ctx, c.req.param('id'), bytes), 201);
  });

  app.post('/api/files/:id/fetch', async (c) => {
    refuseOtherSites(c.env, c.req.raw);
    const ctx = await signedInContext(c);
    return c.json(await fetchFileToCome(ctx, c.req.param('id')), 201);
  });

  /** For an AI that can make web requests, but can't add a connector. */
  app.get('/agents.md', (c) =>
    c.body(agentGuide(new URL(c.env.APP_URL).origin), 200, {
      'content-type': 'text/markdown; charset=utf-8',
      'cache-control': 'public, max-age=300',
    }),
  );

  async function agentContext(env: Env, headers: Headers): Promise<AccountContext> {
    const base = baseContext(env, dependencies);
    return { ...base, actor: await agentWithKey(base, headers) };
  }

  const offeredTo = ({ canWrite }: Actor): Operation[] =>
    [...operations.values()].filter((one) => isOffered(one, canWrite));

  function toolFor(actor: Actor, name: string): Operation {
    const tool = operations.get(name);
    if (!tool || !isOffered(tool, actor.canWrite)) throw new AppError('not_found', 'You have no such tool.');
    return tool;
  }

  const showAgent = (
    c: Context<{ Bindings: Env }>,
    content: ReturnType<typeof signInPage>,
    status: ContentfulStatusCode = 200,
  ) => c.html(content, status, AGENT_PAGE_HEADERS);

  /** For an AI that works in a browser. Its vault types the password, so the AI never sees it. */
  app.get('/agent', async (c) => {
    const actor = await agentWithCookie(baseContext(c.env, dependencies), c.req.raw.headers);
    return showAgent(c, actor ? workPage(actor, offeredTo(actor)) : signInPage());
  });

  app.post('/agent/sign-in', async (c) => {
    refuseOtherSites(c.env, c.req.raw);
    await slowDown(c);
    const { password } = await c.req.parseBody();
    try {
      const cookie = await signInAgent(baseContext(c.env, dependencies), String(password ?? ''));
      return new Response(null, { status: 303, headers: { location: '/agent', 'set-cookie': cookie } });
    } catch (error) {
      if (error instanceof AppError) return showAgent(c, signInPage(error.message), STATUS[error.code]);
      throw error;
    }
  });

  app.post('/agent/sign-out', (c) => {
    refuseOtherSites(c.env, c.req.raw);
    const headers = { location: '/agent', 'set-cookie': SIGNED_OUT_COOKIE };
    return new Response(null, { status: 303, headers });
  });

  app.post('/agent', async (c) => {
    refuseOtherSites(c.env, c.req.raw);
    const base = baseContext(c.env, dependencies);
    const actor = await agentWithCookie(base, c.req.raw.headers);
    if (!actor) return showAgent(c, signInPage('Sign in first.'), 401);
    const body = await c.req.parseBody();
    const [tool, input] = [String(body.tool ?? ''), String(body.input ?? '')];
    try {
      const result = await execute({ ...base, actor }, tool, readTyped(input));
      if (result instanceof FileContent) return sendFile(result);
      return showAgent(c, workPage(actor, offeredTo(actor), { tool, input, result: pretty(result) }));
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      const problem = error.message;
      return showAgent(c, workPage(actor, offeredTo(actor), { tool, input, problem }), STATUS[error.code]);
    }
  });

  app.get('/agent/tools/:name', async (c) => {
    const actor = await agentWithCookie(baseContext(c.env, dependencies), c.req.raw.headers);
    if (!actor) return showAgent(c, signInPage('Sign in first.'), 401);
    const { name, description, input } = toolFor(actor, c.req.param('name'));
    return showAgent(c, toolPage({ name, does: description, input: pretty(inputForAgents(input)) }));
  });

  app.get('/api/agent/tools', async (c) => {
    const { actor } = await agentContext(c.env, c.req.raw.headers);
    return c.json({
      tools: offeredTo(actor).map(({ name, description, access, input }) => ({
        name,
        does: firstSentence(description),
        needs: inputForAgents(input).required ?? [],
        ...(access === 'approval' && { asksFirst: true }),
      })),
    });
  });

  app.get('/api/agent/tools/:name', async (c) => {
    const { actor } = await agentContext(c.env, c.req.raw.headers);
    const tool = toolFor(actor, c.req.param('name'));
    return c.json({ name: tool.name, does: tool.description, input: inputForAgents(tool.input) });
  });

  app.post('/api/agent/tools/:name', async (c) => {
    const ctx = await agentContext(c.env, c.req.raw.headers);
    const result = await execute(ctx, c.req.param('name'), await readJson(c.req.raw));
    return result instanceof FileContent ? sendFile(result) : c.json(result);
  });

  app.get('/api/export', async (c) => exportEverything(await signedInContext(c)));

  app.get('/api/tax-time/:clusterId/:year', async (c) => {
    const ctx = await signedInContext(c);
    const { clusterId, year } = c.req.param();
    const worksheet = await execute(ctx, 'get_tax_worksheet', { clusterId, year: Number(year) });
    return new Response(worksheetCsv(worksheet as TaxWorksheet), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="Tax worksheet ${Number(year)}.csv"`,
      },
    });
  });

  app.get('/api/tax-pack/:clusterId/:year', async (c) => {
    const { clusterId, year } = c.req.param();
    return taxPack(await signedInContext(c), clusterId, Number(year));
  });

  app.get('/api/listings/:id/photos', async (c) =>
    downloadListingPhotos(await signedInContext(c), c.req.param('id')),
  );

  /** Its pages, as pictures. It's a request of its own, because an operation takes no files. */
  app.post('/api/leases/read', async (c) => {
    refuseOtherSites(c.env, c.req.raw);
    const ctx = await signedInContext(c);
    const body = await readUpTo(c.req.raw.body, MOST_LEASE_BYTES);
    const headers = { 'content-type': c.req.header('content-type') ?? '' };
    const form = await new Response(body, { headers }).formData().catch(() => new FormData());
    return c.json(await readLeaseFor(ctx, await leasePagesIn(form)));
  });

  app.put('/api/uploads/:token', async (c) =>
    c.json(await receiveUpload(baseContext(c.env, dependencies), c.req.param('token'), c.req.raw.body), 201),
  );

  /** Anyone may ask, so each network address gets a few a minute. It is a POST to keep addresses out of the logs. */
  app.post('/api/check', async (c) => {
    await slowDown(c);
    return c.json(await checkAddress(c.env.COUNTIES ?? null, await readJson(c.req.raw), new Date()));
  });

  /** Never says what the link is, or whether the address was already on the list. That's for its owner's mailbox. */
  app.post('/api/reminders', async (c) => {
    await slowDown(c);
    const language = languageOf(c.req.raw.headers);
    await askForReminder(baseContext(c.env, dependencies), await readJson(c.req.raw), language);
    return c.json({ ok: true });
  });

  /** A POST, because mail programs open links ahead of time to check them. */
  app.post('/api/reminders/:id', async (c) =>
    c.json(await confirmReminder(baseContext(c.env, dependencies), c.req.param('id'))),
  );

  app.delete('/api/reminders/:id', async (c) => {
    await dropReminder(c.env.DB, c.req.param('id'));
    return c.json({ ok: true });
  });

  /** For whoever scans the sticker inside a rental. They have no account. */
  app.get('/api/unit/:token', async (c) => c.json(await readSticker(c.env.DB, c.req.param('token'))));

  app.get('/api/unit/:token/photos/:id', async (c) => {
    const base = baseContext(c.env, dependencies);
    const photo = await readWaterPhoto(base, c.req.param('token'), c.req.param('id'));
    return sendToStranger(c.env, photo, { isDemo: base.settings.isDemo, isSmall: false });
  });

  app.post('/api/unit/:token/reports', async (c) =>
    c.json(await receiveReport(baseContext(c.env, dependencies), c.req.param('token'), c.req.raw.body), 201),
  );

  /** For whoever scans the sign in the yard. They have no account. */
  app.get('/api/home/:code', async (c) =>
    c.json(await readSign(baseContext(c.env, dependencies), c.req.param('code'))),
  );

  app.get('/api/home/:code/photos/:id', async (c) => {
    const base = baseContext(c.env, dependencies);
    const photo = await readSignPhoto(base, c.req.param('code'), c.req.param('id'));
    const isSmall = c.req.query('small') !== undefined;
    return sendToStranger(c.env, photo, { isDemo: base.settings.isDemo, isSmall });
  });

  app.post('/api/home/:code/:listingId', async (c) => {
    await slowDown(c);
    const { code, listingId } = c.req.param();
    const body = await readSmallJson(c.req.raw);
    const base = baseContext(c.env, dependencies);
    return c.json(await applyFor(base, code, listingId, body, originOf(c.req.raw.headers)), 201);
  });

  app.get('/api/application/:token', async (c) =>
    c.json(await readMyApplication(baseContext(c.env, dependencies), c.req.param('token'))),
  );

  app.post('/api/application/:token', async (c) => {
    const body = await readSmallJson(c.req.raw);
    const base = baseContext(c.env, dependencies);
    return c.json(await finishPart(base, c.req.param('token'), body, originOf(c.req.raw.headers)));
  });

  app.delete('/api/application/:token', async (c) =>
    c.json(await takeBackApplication(baseContext(c.env, dependencies), c.req.param('token'))),
  );

  /** For whoever got a link to sign a paper. Reading it changes nothing, because mail programs open links by themselves. */
  app.get('/api/sign/:token', async (c) =>
    c.json(await readPaperToSign(baseContext(c.env, dependencies), c.req.param('token'))),
  );

  app.post('/api/sign/:token', async (c) =>
    c.json(
      await signByLink(
        baseContext(c.env, dependencies),
        c.req.param('token'),
        await readSmallJson(c.req.raw),
        originOf(c.req.raw.headers),
      ),
    ),
  );

  app.post('/api/sign/:token/no', async (c) =>
    c.json(
      await declineByLink(
        baseContext(c.env, dependencies),
        c.req.param('token'),
        await readSmallJson(c.req.raw),
      ),
    ),
  );

  app.get('/api/sign/:token/photos/:id', async (c) => {
    const base = baseContext(c.env, dependencies);
    return sendPaperPhoto(c, base.settings.isDemo, () =>
      readPhotoToSign(base, c.req.param('token'), c.req.param('id')),
    );
  });

  /** The same for the owner, also when the photo isn't in their files anymore. */
  app.get('/api/signings/:id/photos/:photoId', async (c) => {
    const ctx = await signedInContext(c);
    const asked = { signingId: c.req.param('id'), photoId: c.req.param('photoId') };
    return sendPaperPhoto(c, ctx.settings.isDemo, async () => {
      const photo = await execute(ctx, 'read_signing_photo', asked);
      if (!(photo instanceof FileContent)) throw new Error('read_signing_photo did not return a file');
      return photo;
    });
  });

  app.get('/api/sign/:token/sent.pdf', async (c) => {
    const body = await readSentPaper(baseContext(c.env, dependencies), c.req.param('token'));
    return new Response(body, {
      headers: { 'content-type': 'application/pdf', 'cache-control': 'private, no-store' },
    });
  });

  app.get('/api/sign/:token/paper.pdf', async (c) => {
    const { body, name } = await readSignedPaper(baseContext(c.env, dependencies), c.req.param('token'));
    return new Response(body, {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
        'cache-control': 'private, no-store',
      },
    });
  });

  app.get('/api/site', (c) => {
    const { isDemo, people, isOpeningSoon, contactEmail, sourceUrl, runBy, lawOf } = readSettings(c.env);
    const { readReceipt, askRents } = baseContext(c.env, dependencies);
    const isOpen = people === null;
    return c.json({
      isDemo,
      isOpen,
      isOpeningSoon,
      contactEmail,
      sourceUrl,
      runBy,
      lawOf,
      readsReceipts: readReceipt !== null,
      looksUpRents: askRents !== null,
    } satisfies Site);
  });

  app.post('/api/demo', async (c) =>
    welcomeGuest(demoContext(c.env, dependencies), await authFor(c.env), c.req.raw),
  );

  app.post('/api/demo/ask', async (c) => {
    refuseOtherSites(c.env, c.req.raw);
    const base = demoContext(c.env, dependencies);
    const { actor } = await signedInContext(c);
    const asked = z.object({ ask: z.enum(DEMO_ASK_IDS) }).safeParse(await readJson(c.req.raw));
    if (!asked.success) throw new AppError('invalid_input', 'The demo’s AI doesn’t know that one.');
    const stage = openStage(base, await homeOf(base.db, actor.userId));
    return c.json(await answerAsk(stage, asked.data.ask));
  });

  app.all('/mcp', async (c) =>
    handleAgentRequest(await authFor(c.env), baseContext(c.env, dependencies), c.req.raw),
  );

  /**
   * Cloudflare serves the files of the website by itself and only asks here about an address that isn't one. That's a
   * page, or a file from a version that hasn't reached this server yet. Answering the second with a page would break
   * the site for that person, because their browser keeps what it gets for a script.
   */
  app.notFound(async (c) => {
    const { pathname } = new URL(c.req.url);
    const isPage = c.req.method === 'GET' && !NOT_A_PAGE.test(pathname);
    if (!isPage) return c.text('Not found', 404, { 'cache-control': 'no-store' });
    const page = await dependencies.readWebsite(c.env, c.req.raw.headers);
    const response = new Response(page.body, page);
    if (/^\/(unit|sign|home|application)\//.test(pathname)) response.headers.set('x-robots-tag', 'noindex');
    return response;
  });

  app.onError((error, c) => {
    if (error instanceof AppError) {
      if (error.code === 'too_many_tries') c.header('X-Retry-After', String(CHECK_PERIOD_SECONDS));
      return c.json({ error: { code: error.code, message: error.message } }, STATUS[error.code]);
    }
    console.error(error);
    return c.json({ error: { code: 'internal', message: 'Something went wrong on our side.' } }, 500);
  });

  return app;
}

/** What the server answers itself, and files, which have an ending such as .js. */
const NOT_A_PAGE = /^\/(api|mcp|agent|\.well-known)(\/|$)|\.\w+$/;

const pretty = (result: unknown): string => JSON.stringify(result, null, 2);

function readTyped(input: string): unknown {
  try {
    return JSON.parse(input.trim() || '{}');
  } catch {
    throw new AppError('invalid_input', 'That is not valid JSON.');
  }
}

const sendJpeg = (bytes: Uint8Array): Response =>
  new Response(bytes, {
    headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600' },
  });

function sendFile({ file, body }: FileContent): Response {
  return new Response(body.body, {
    headers: {
      'content-type': file.contentType,
      'content-length': String(file.sizeBytes),
      'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
    },
  });
}

/** Never the photo itself, because it can say where and with which phone it was taken. */
async function sendToStranger(
  env: Env,
  photo: FileContent,
  { isDemo, isSmall }: { isDemo: boolean; isSmall: boolean },
): Promise<Response> {
  // The demo's pictures are small already, and say nothing.
  if (isDemo && photo.file.contentType !== 'image/heic') return sendFile(photo);
  if (isSmall) {
    const small = await smallPhoto(env, photo);
    if (!small) throw notFound('photo');
    return sendFile(small);
  }
  await photo.body.body.cancel();
  const large = await printPhoto(env, photo.file.id);
  if (!large) throw notFound('photo');
  return sendJpeg(large);
}

const firstSentence = (text: string): string => /^.+?[.!?](?=\s|$)/s.exec(text)?.[0] ?? text;

/** For what anyone may do without an account. */
async function slowDown(c: Context<{ Bindings: Env }>): Promise<void> {
  const { success } = await c.env.CHECKS.limit({ key: c.req.header('cf-connecting-ip') ?? 'unknown' });
  if (!success) throw new AppError('too_many_tries', 'Too many tries. Wait a minute, then try again.');
}

function refuseOtherSites(env: Env, request: Request): void {
  const origin = request.headers.get('origin');
  if (origin !== null && origin !== new URL(env.APP_URL).origin) {
    throw new AppError('forbidden', 'This request came from another site.');
  }
}

/** Requiring JSON means a form on another site cannot make a signed-in person's browser send this. */
/** From somebody without an account, who may send anything. A drawn signature is about 20 KB. */
async function readSmallJson(request: Request): Promise<unknown> {
  const bytes = await readUpTo(request.body, MAX_SIGNATURE_BYTES);
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new AppError('invalid_input', 'That is not valid JSON.');
  }
}

async function readJson(request: Request): Promise<unknown> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.startsWith('application/json')) throw new AppError('invalid_input', 'Send JSON.');
  try {
    return await request.json();
  } catch {
    throw new AppError('invalid_input', 'That is not valid JSON.');
  }
}
