import type { MyApplication } from '../../shared/applying.ts';
import { daysAfter, MS_PER_DAY } from '../../shared/dates.ts';
import { withTakenAt } from '../../shared/photo-date.ts';
import type { ReceiptRead } from '../../shared/receipt-reading.ts';
import { CONSENT_VERSION } from '../../shared/signing.ts';
import { applyFor, finishPart } from '../applying.ts';
import { execute } from '../execute.ts';
import { receiveUpload } from '../files.ts';
import { UNLIMITED } from '../settings.ts';
import { signByLink } from '../signing.ts';
import { receiveReport } from '../sticker.ts';
import type { DemoBase } from './account.ts';
import type { Place } from './copy.ts';

type Input = Record<string, unknown>;

/** Runs one of ypuf's own operations, so that the sample can't hold anything a real account couldn't. */
export type Do = <Result = { id: string }>(operation: string, input?: Input) => Promise<Result>;

/** The scripted AI's name, wherever ypuf says who did something. */
export const DEMO_AGENT = 'Demo AI';

export interface Stage {
  clusterId: string;
  /** The date this many days from today. Negative for the past. */
  day: (days: number) => string;
  /** Acts as the landlord, that many days ago. */
  landlord: (daysAgo?: number) => Do;
  /** Acts as the landlord's AI, that many days ago. */
  agent: (daysAgo?: number) => Do;
  /** Adds one of the pictures in public/demo as a file. `place` says what it belongs to, `takenOn` what the camera says. */
  addPicture: (
    picture: string,
    kind: string,
    name: string,
    place: Input,
    daysAgo?: number,
    takenOn?: string,
  ) => Promise<string>;
  /** What reading finds on a picture is written ahead of time, because nothing leaves the demo. */
  haveRead: (fileId: string, read: ReceiptRead) => Promise<void>;
  /** What others ask nearby is made up, too. */
  haveAsked: (leaseId: string, answer: unknown, daysAgo: number) => Promise<void>;
  /** Signs the way a tenant does: with the link from the email. */
  signByLink: (link: string, signature: Input, daysAgo: number) => Promise<void>;
  /** Applies the way a stranger does: by scanning the sign in the yard. */
  applyFromSign: (signUrl: string, listingId: string, form: Input, daysAgo: number) => Promise<MyApplication>;
  /** The part of somebody who applies together with them. */
  finishPart: (link: string, form: Input, daysAgo: number) => Promise<void>;
  /** Reports a repair the way a tenant does: by scanning the sticker. */
  reportFromSticker: (token: string, report: Input, pictures: string[], daysAgo: number) => Promise<void>;
}

const ON_A_PHONE = { ip: '203.0.113.24', browser: 'Safari on an iPhone' };

async function dated(
  picture: ReadableStream<Uint8Array> | null,
  day: string,
): Promise<ReadableStream<Uint8Array> | null> {
  const bytes = new Uint8Array(await new Response(picture).arrayBuffer());
  return new Response(withTakenAt(bytes, `${day.replaceAll('-', ':')} 10:00:00`)).body;
}

const lastPart = (url: string): string => url.split('/').at(-1) ?? '';

export function openStage(base: DemoBase, { userId, clusterId }: Place): Stage {
  const today = base.now.toISOString().slice(0, 10);
  const baseAt = (daysAgo: number): DemoBase => ({
    ...base,
    now: new Date(base.now.getTime() - daysAgo * MS_PER_DAY),
  });
  const act =
    (agentName: string | null) =>
    (daysAgo = 0): Do =>
    (operation, input = {}) =>
      execute(
        { ...baseAt(daysAgo), actor: { userId, agentName, canWrite: true } },
        operation,
        input,
      ) as Promise<never>;
  const landlord = act(null);
  const send = async (uploadUrl: string, picture: string, daysAgo: number, takenOn?: string) => {
    const token = lastPart(uploadUrl);
    const drawn = await base.readPicture(picture);
    const { id } = await receiveUpload(baseAt(daysAgo), token, takenOn ? await dated(drawn, takenOn) : drawn);
    return id;
  };
  return {
    clusterId,
    day: (days) => daysAfter(today, days),
    landlord,
    agent: act(DEMO_AGENT),
    async addPicture(picture, kind, name, place, daysAgo = 0, takenOn) {
      const input = { clusterId, kind, name, ...place };
      const { uploadUrl } = await landlord(daysAgo)<{ uploadUrl: string }>('create_upload', input);
      return send(uploadUrl, picture, daysAgo, takenOn);
    },
    async haveRead(fileId, read) {
      const actor = { userId, agentName: null, canWrite: true };
      const settings = { ...base.settings, receiptReadsPerMonth: UNLIMITED };
      const ctx = { ...base, settings, actor, readReceipt: async () => read };
      await execute(ctx, 'set_receipt_reading', { isOn: true });
      await execute(ctx, 'read_receipt', { fileId });
    },
    async haveAsked(leaseId, answer, daysAgo) {
      const settings = { ...base.settings, rentLookupsPerMonth: UNLIMITED };
      const actor = { userId, agentName: null, canWrite: true };
      const ctx = { ...baseAt(daysAgo), settings, actor, askRents: async () => answer };
      await execute(ctx, 'look_up_rents', { leaseId });
    },
    async signByLink(link, signature, daysAgo) {
      const form = { ...signature, consentVersion: CONSENT_VERSION };
      await signByLink(baseAt(daysAgo), lastPart(link), form, ON_A_PHONE);
    },
    applyFromSign: (signUrl, listingId, form, daysAgo) =>
      applyFor(baseAt(daysAgo), lastPart(signUrl), listingId, form, ON_A_PHONE),
    async finishPart(link, form, daysAgo) {
      await finishPart(baseAt(daysAgo), lastPart(link), form, ON_A_PHONE);
    },
    async reportFromSticker(token, report, pictures, daysAgo) {
      const body = new Response(JSON.stringify({ ...report, photos: pictures.length })).body;
      const { photoUploads } = await receiveReport(baseAt(daysAgo), token, body);
      await Promise.all(photoUploads.map((url, i) => send(url, pictures[i] ?? '', daysAgo)));
    },
  };
}
