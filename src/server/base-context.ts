import type { AccountContext, EmailMessage } from './context.ts';
import type { DemoBase } from './demo/account.ts';
import { AppError } from './errors.ts';
import { readSettings } from './settings.ts';
import { createVault } from './vault.ts';

export type Env = Cloudflare.Env;

/** What differs between the real server and a test. */
export interface AppDependencies {
  sendEmail: (env: Env, message: EmailMessage) => Promise<void>;
  /** One of the pictures in public/demo. */
  readPicture: (env: Env, name: string) => Promise<ReadableStream<Uint8Array> | null>;
  /** The one file behind every page of the website. */
  readWebsite: (env: Env, headers: Headers) => Promise<Response>;
  askWeather: AccountContext['askWeather'];
}

/** Loads Claude's library on the way, because it's half as big as everything else here and few requests need it. */
function readerWith(claudeKey: string, images: ImagesBinding): NonNullable<AccountContext['readReceipt']> {
  return async (receipt) => {
    const { claudeWith, readReceipt } = await import('./receipt-reader.ts');
    return readReceipt(claudeWith(claudeKey), images, receipt);
  };
}

/** Everything an operation needs, except who is asking. */
export function baseContext(
  env: Env,
  { sendEmail, askWeather }: AppDependencies,
): Omit<AccountContext, 'actor'> {
  const settings = readSettings(env);
  const claudeKey = settings.isDemo ? '' : env.ANTHROPIC_API_KEY;
  return {
    db: env.DB,
    counties: env.COUNTIES ?? null,
    files: env.FILES,
    settings,
    now: new Date(),
    sendEmail: settings.isDemo ? async () => {} : (message) => sendEmail(env, message),
    vault: createVault(env.BETTER_AUTH_SECRET),
    sendToBucket: (request) => fetch(request),
    askWeather,
    readReceipt: claudeKey ? readerWith(claudeKey, env.IMAGES) : null,
  };
}

export function demoContext(env: Env, dependencies: AppDependencies): DemoBase {
  const base = baseContext(env, dependencies);
  if (!base.settings.isDemo) throw new AppError('not_found', 'This ypuf is not a demo.');
  return { ...base, readPicture: (name) => dependencies.readPicture(env, name) };
}
