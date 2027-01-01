import { bookletPath } from '../shared/lead.ts';
import { PAPER_FONT_PATHS } from '../shared/papers/font-paths.ts';
import type { AccountContext, EmailMessage } from './context.ts';
import type { DemoBase } from './demo/account.ts';
import { OLD_LEASE_READ } from './demo/old-lease.ts';
import { AppError } from './errors.ts';
import { areaPath } from './government-rents.ts';
import { photosFor } from './paper-photos.ts';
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
  sendToPushService: AccountContext['sendToPushService'];
}

type Readers = Pick<AccountContext, 'readReceipt' | 'readLabel' | 'readLease'>;

/** A lease has many pages. */
const GIVE_UP_ON_LEASE_AFTER_MS = 90_000;

/** Loads Claude's library on the way, because it's half as big as everything else here and few requests need it. */
function readersWith(claudeKey: string | undefined, images: ImagesBinding): Readers {
  if (!claudeKey) return { readReceipt: null, readLabel: null, readLease: null };
  const claude = async (giveUpAfterMs?: number) =>
    (await import('./picture-reader.ts')).claudeWith(claudeKey, giveUpAfterMs);
  return {
    async readReceipt(receipt) {
      const { readReceipt } = await import('./receipt-reader.ts');
      return readReceipt(await claude(), images, receipt);
    },
    async readLabel(label) {
      const { readLabel } = await import('./label-reader.ts');
      return readLabel(await claude(), images, label);
    },
    async readLease(lease) {
      const { readLease } = await import('./lease-reader.ts');
      return readLease(await claude(GIVE_UP_ON_LEASE_AFTER_MS), lease);
    },
  };
}

/** Letters that the fonts lack, and PDFs and photos that nobody can read, are for the person to fix. */
async function orSay<Result>(work: () => Promise<Result>): Promise<Result> {
  const [{ LettersMissing, PhotoMissing }, { PdfProblem }] = await Promise.all([loadPdf(), loadOwnPdf()]);
  try {
    return await work();
  } catch (error) {
    if (error instanceof PdfProblem) throw new AppError('invalid_input', error.message);
    if (error instanceof PhotoMissing) {
      throw new AppError(
        'invalid_input',
        `A photo of “${error.room}” can’t be opened right now. Try again later. If that doesn’t help, take it again.`,
      );
    }
    if (!(error instanceof LettersMissing)) throw error;
    throw new AppError(
      'invalid_input',
      `The PDF can’t show these letters: ${error.letters}. Write the name in Latin letters.`,
    );
  }
}

/** Working with PDFs takes more code than everything else here, and few requests need it. */
const loadPdf = () => import('../shared/papers/pdf.ts');
const loadOwnPdf = () => import('../shared/papers/own-pdf.ts');

/** A file of the website itself, so it has to be there. */
async function readAsset(env: Env, path: string): Promise<ArrayBuffer> {
  const response = await env.ASSETS.fetch(new URL(path, env.APP_URL));
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.arrayBuffer();
}

function pdfToolsWith(env: Env, isDemo: boolean): Pick<AccountContext, 'drawPaper' | 'ownPdf'> {
  const readFonts = async () => {
    const [regular, bold, title] = await Promise.all([
      readAsset(env, PAPER_FONT_PATHS.regular),
      readAsset(env, PAPER_FONT_PATHS.bold),
      readAsset(env, PAPER_FONT_PATHS.title),
    ]);
    return { regular, bold, title };
  };
  return {
    drawPaper: (paper, signatures, options) =>
      orSay(async () => {
        const [{ paperPdf }, fonts, photos] = await Promise.all([
          loadPdf(),
          readFonts(),
          photosFor(env, paper, { isDemo }),
        ]);
        return paperPdf(paper, fonts, signatures, { photos, ...options });
      }),
    ownPdf: {
      check: (bytes) => orSay(async () => (await loadOwnPdf()).checkPdf(bytes)),
      fill: (bytes, boxes) =>
        orSay(async () => (await loadOwnPdf()).fillPdf(bytes, boxes, await readFonts())),
      sign: (bytes, marks, end, signatures) =>
        orSay(async () => (await loadOwnPdf()).signPdf(bytes, marks, { end, signatures }, await readFonts())),
    },
  };
}

/** Everything an operation needs, except who is asking. */
export function baseContext(
  env: Env,
  { sendEmail, askWeather, sendToPushService }: AppDependencies,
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
    sendToPushService,
    askWeather,
    ...readersWith(claudeKey, env.IMAGES),
    ...(settings.isDemo && { readLease: async () => OLD_LEASE_READ }),
    askRents: rentKey ? (question) => askRentCast(rentKey, question) : null,
    ...pdfToolsWith(env, settings.isDemo),
    readBooklet: async (edition) => new Uint8Array(await readAsset(env, bookletPath(edition))),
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
