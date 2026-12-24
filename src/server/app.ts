import { AsyncLocalStorage } from 'node:async_hooks';
import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { mayComeIn, onUserCreated } from './accounts.ts';
import { type Auth, createAuth } from './auth.ts';
import type { AccountContext, Actor, EmailMessage } from './context.ts';
import { signInEmail } from './email.ts';
import { AppError, type ErrorCode } from './errors.ts';
import { execute } from './execute.ts';
import { exportEverything } from './export.ts';
import { FileContent, receiveUpload } from './files.ts';
import { downloadListingPhotos } from './listing-photos.ts';
import { handleAgentRequest } from './mcp.ts';
import { readSettings } from './settings.ts';
import { readSticker, receiveReport } from './sticker.ts';
import { checkAddress } from './taxes/public-check.ts';
import { createVault } from './vault.ts';

export type Env = Cloudflare.Env;

export interface AppDependencies {
  sendEmail: (env: Env, message: EmailMessage) => Promise<void>;
}

const STATUS: Record<ErrorCode, ContentfulStatusCode> = {
  invalid_input: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  limit_reached: 403,
  unavailable: 503,
};

/** The period of the CHECKS limit in cloudflare.config.ts. */
const CHECK_PERIOD_SECONDS = 60;

export function createApp({ sendEmail }: AppDependencies) {
  const app = new Hono<{ Bindings: Env }>();
  const auths = new WeakMap<Env, Auth>();
  const signInEmails = new AsyncLocalStorage<{ problem: AppError | null }>();

  function authFor(env: Env): Auth {
    const existing = auths.get(env);
    if (existing) return existing;
    const auth = createAuth({
      database: env.DB,
      appUrl: env.APP_URL,
      secret: env.BETTER_AUTH_SECRET,
      onUserCreated: (userId) => onUserCreated(env.DB, userId, new Date()),
      sendSignInCode: async (email, code) => {
        const outcome = signInEmails.getStore() ?? { problem: null };
        if (!(await mayComeIn(env.DB, email.toLowerCase(), readSettings(env).people))) {
          outcome.problem = new AppError(
            'forbidden',
            'This ypuf is private. Ask its owner to invite this email address.',
          );
          return;
        }
        try {
          await sendEmail(env, signInEmail(env.APP_URL, email, code));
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

  function baseContext(env: Env): Omit<AccountContext, 'actor'> {
    return {
      db: env.DB,
      counties: env.COUNTIES ?? null,
      files: env.FILES,
      settings: readSettings(env),
      now: new Date(),
      sendEmail: (message) => sendEmail(env, message),
      vault: createVault(env.BETTER_AUTH_SECRET),
      sendToBucket: (request) => fetch(request),
    };
  }

  async function signedInContext(env: Env, headers: Headers): Promise<AccountContext> {
    const session = await authFor(env).api.getSession({ headers });
    if (!session) throw new AppError('unauthenticated', 'Sign in first.');
    const actor: Actor = { userId: session.user.id, agentName: null, canWrite: true };
    return { ...baseContext(env), actor };
  }

  app.use('/api/*', async (c, next) => {
    await next();
    if (!c.res.headers.has('cache-control')) c.res.headers.set('cache-control', 'no-store');
  });

  app.get('/api/health', (c) => c.json({ ok: true }));

  /** Better Auth keeps it to itself when no email went out. The person would wait for a code that never comes. */
  app.post('/api/auth/email-otp/send-verification-otp', async (c) => {
    const outcome: { problem: AppError | null } = { problem: null };
    const response = await signInEmails.run(outcome, () => authFor(c.env).handler(c.req.raw));
    if (outcome.problem) throw outcome.problem;
    return response;
  });

  app.all('/api/auth/*', (c) => authFor(c.env).handler(c.req.raw));
  app.all('/.well-known/oauth-authorization-server/*', (c) => authFor(c.env).handler(c.req.raw));
  app.all('/.well-known/oauth-protected-resource', (c) => authFor(c.env).handler(c.req.raw));
  app.all('/.well-known/oauth-protected-resource/*', (c) => authFor(c.env).handler(c.req.raw));

  app.post('/api/op/:name', async (c) => {
    const origin = c.req.header('origin');
    if (origin !== undefined && origin !== new URL(c.env.APP_URL).origin) {
      throw new AppError('forbidden', 'This request came from another site.');
    }
    const ctx = await signedInContext(c.env, c.req.raw.headers);
    const result = await execute(ctx, c.req.param('name'), await readJson(c.req.raw));
    return c.json(result);
  });

  app.get('/api/files/:id', async (c) => {
    const ctx = await signedInContext(c.env, c.req.raw.headers);
    const content = await execute(ctx, 'read_file', { fileId: c.req.param('id') });
    if (!(content instanceof FileContent)) throw new Error('read_file did not return a file');
    return new Response(content.body.body, {
      headers: {
        'content-type': content.file.contentType,
        'content-length': String(content.file.sizeBytes),
        'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(content.file.name)}`,
        'cache-control': 'private, max-age=3600',
        'x-content-type-options': 'nosniff',
      },
    });
  });

  app.get('/api/export', async (c) => exportEverything(await signedInContext(c.env, c.req.raw.headers)));

  app.get('/api/listings/:id/photos', async (c) =>
    downloadListingPhotos(await signedInContext(c.env, c.req.raw.headers), c.req.param('id')),
  );

  app.put('/api/uploads/:token', async (c) =>
    c.json(await receiveUpload(baseContext(c.env), c.req.param('token'), c.req.raw.body), 201),
  );

  /** Anyone may ask, so each network address gets a few a minute. It is a POST to keep addresses out of the logs. */
  app.post('/api/check', async (c) => {
    const { success } = await c.env.CHECKS.limit({ key: c.req.header('cf-connecting-ip') ?? 'unknown' });
    if (!success) {
      const error = { code: 'too_many_tries', message: 'Too many tries. Wait a minute, then try again.' };
      return c.json({ error }, 429, { 'X-Retry-After': String(CHECK_PERIOD_SECONDS) });
    }
    return c.json(await checkAddress(c.env.COUNTIES ?? null, await readJson(c.req.raw), new Date()));
  });

  /** For whoever scans the sticker inside a rental. They have no account. */
  app.get('/api/unit/:token', async (c) => c.json(await readSticker(c.env.DB, c.req.param('token'))));

  app.post('/api/unit/:token/reports', async (c) =>
    c.json(await receiveReport(baseContext(c.env), c.req.param('token'), c.req.raw.body), 201),
  );

  app.all('/mcp', (c) => handleAgentRequest(authFor(c.env), baseContext(c.env), c.req.raw));

  app.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json({ error: { code: error.code, message: error.message } }, STATUS[error.code]);
    }
    console.error(error);
    return c.json({ error: { code: 'internal', message: 'Something went wrong on our side.' } }, 500);
  });

  return app;
}

/** Requiring JSON means a form on another site cannot make a signed-in person's browser send this. */
async function readJson(request: Request): Promise<unknown> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.startsWith('application/json')) throw new AppError('invalid_input', 'Send JSON.');
  try {
    return await request.json();
  } catch {
    throw new AppError('invalid_input', 'That is not valid JSON.');
  }
}
