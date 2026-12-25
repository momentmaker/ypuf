import type { AccountContext, EmailMessage } from './context.ts';
import type { DemoBase } from './demo/account.ts';
import { AppError } from './errors.ts';
import { areaPath } from './government-rents.ts';
import { askRentCast } from './rentcast.ts';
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

type Readers = Pick<AccountContext, 'readReceipt' | 'readLabel'>;

/** Loads Claude's library on the way, because it's half as big as everything else here and few requests need it. */
function readersWith(claudeKey: string | undefined, images: ImagesBinding): Readers {
  if (!claudeKey) return { readReceipt: null, readLabel: null };
  const claude = async () => (await import('./picture-reader.ts')).claudeWith(claudeKey);
  return {
    async readReceipt(receipt) {
      const { readReceipt } = await import('./receipt-reader.ts');
      return readReceipt(await claude(), images, receipt);
    },
    async readLabel(label) {
      const { readLabel } = await import('./label-reader.ts');
      return readLabel(await claude(), images, label);
    },
  };
}

/** Everything an operation needs, except who is asking. */
export function baseContext(
  env: Env,
  { sendEmail, askWeather }: AppDependencies,
): Omit<AccountContext, 'actor'> {
  const settings = readSettings(env);
  const claudeKey = settings.isDemo ? '' : env.ANTHROPIC_API_KEY;
  const rentKey = settings.isDemo ? '' : env.RENTCAST_API_KEY;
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
    ...readersWith(claudeKey, env.IMAGES),
    askRents: rentKey ? (question) => askRentCast(rentKey, question) : null,
    async drawPaper(paper, signatures) {
      // Drawing takes more code than everything else here, and few requests need it.
      const { LettersMissing, PAPER_FONT_PATHS, paperPdf } = await import('../shared/papers/pdf.ts');
      const readFont = async (path: string) => {
        const response = await env.ASSETS.fetch(new URL(path, env.APP_URL));
        if (!response.ok) throw new Error(`${path} answered ${response.status}`);
        return response.arrayBuffer();
      };
      const [regular, bold, title] = await Promise.all([
        readFont(PAPER_FONT_PATHS.regular),
        readFont(PAPER_FONT_PATHS.bold),
        readFont(PAPER_FONT_PATHS.title),
      ]);
      try {
        return await paperPdf(paper, { regular, bold, title }, signatures);
      } catch (error) {
        if (!(error instanceof LettersMissing)) throw error;
        throw new AppError(
          'invalid_input',
          `The PDF can’t show these letters: ${error.letters}. Write the name in Latin letters.`,
        );
      }
    },
    async readGovernmentRents(zip) {
      const response = await env.ASSETS.fetch(new URL(areaPath(zip), env.APP_URL));
      return response.ok ? response.json() : null;
    },
  };
}

export function demoContext(env: Env, dependencies: AppDependencies): DemoBase {
  const base = baseContext(env, dependencies);
  if (!base.settings.isDemo) throw new AppError('not_found', 'This ypuf is not a demo.');
  return { ...base, readPicture: (name) => dependencies.readPicture(env, name) };
}
