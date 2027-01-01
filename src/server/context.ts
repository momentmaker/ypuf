import type { LabelRead } from '../shared/equipment.ts';
import type { LeaseRead } from '../shared/lease-reading.ts';
import type { FilledBox, Mark } from '../shared/own-papers.ts';
import type { PdfCheck } from '../shared/papers/own-pdf.ts';
import type { Paper } from '../shared/papers/paper.ts';
import type { SignedAs } from '../shared/papers/pdf.ts';
import type { ReceiptRead } from '../shared/receipt-reading.ts';
import type { Role } from '../shared/roles.ts';
import type { SendToBucket } from './bucket.ts';
import type { Label } from './label-reader.ts';
import type { SignedLease } from './lease-reader.ts';
import type { Receipt } from './receipt-reader.ts';
import type { RentQuestion } from './rentcast.ts';
import type { Settings } from './settings.ts';
import type { Vault } from './vault.ts';

/** What the log calls records that came in on their own. They aren't an AI's work. */
export const STICKER_NAME = 'Unit sticker';
export const EMAIL_NAME = 'Email';
export const AUTOPAY_NAME = 'Autopay';
/** Somebody with a link signed a paper, or said no to it. */
export const SIGNING_NAME = 'Signing link';
/** Somebody applied for a home, or took that back. */
export const APPLICANT_NAME = 'Yard sign';
/** Sends what the house rules allow, and adds each year's property tax bill. */
export const YPUF_NAME = 'ypuf';

/** Names in the log that are nobody's AI. */
export const NOT_AGENTS = [STICKER_NAME, EMAIL_NAME, AUTOPAY_NAME, SIGNING_NAME, APPLICANT_NAME, YPUF_NAME];

/** Whether somebody's AI is doing this, and not the person or ypuf itself. */
export const isAgent = ({ agentName }: Pick<Actor, 'agentName'>): boolean =>
  agentName !== null && !NOT_AGENTS.includes(agentName);

export interface Actor {
  userId: string;
  /** Set when an AI agent is acting for this person, or when a record came in on its own. */
  agentName: string | null;
  canWrite: boolean;
}

export interface EmailMessage {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  /** Whose name it carries. Leave out for a message from ypuf itself. */
  fromName?: string;
  replyTo?: string;
  /** `content` is in base64. */
  attachments?: { filename: string; content: string; type: string }[];
}

export interface AccountContext {
  db: D1Database;
  /** What appraisal districts say about homes. Null when this install has none. */
  counties: D1Database | null;
  files: R2Bucket;
  settings: Settings;
  actor: Actor;
  now: Date;
  sendEmail: (message: EmailMessage) => Promise<void>;
  vault: Vault;
  sendToBucket: SendToBucket;
  /** Hands a message for a phone to the company behind its browser. */
  sendToPushService: (request: Request) => Promise<Response>;
  /** Asks the National Weather Service for something, by its path. */
  askWeather: (path: string) => Promise<unknown>;
  /** Has Claude read a receipt. Null when this install has no key for it. */
  readReceipt: ((receipt: Receipt) => Promise<ReceiptRead>) | null;
  /** The same for the label of a water heater, a fridge, and so on. */
  readLabel: ((label: Label) => Promise<LabelRead>) | null;
  readLease: ((lease: SignedLease) => Promise<LeaseRead>) | null;
  /** Asks RentCast what similar homes ask. Null when this install has no key for it. */
  askRents: ((question: RentQuestion) => Promise<unknown>) | null;
  /** Draws a paper as a PDF, with the signatures on its lines. `needsPhotos` refuses one with a photo that can't be opened. */
  drawPaper: (
    paper: Paper,
    signatures: SignedAs[],
    options?: { needsPhotos: boolean },
  ) => Promise<Uint8Array>;
  /** Reads and writes a PDF of the owner's own. */
  ownPdf: OwnPdfTools;
  /** EPA's booklet about lead, by its edition. */
  readBooklet: (edition: string) => Promise<Uint8Array>;
  /** HUD's rents around a ZIP code. Null when there are none. */
  readGovernmentRents: (zip: string) => Promise<unknown>;
}

export interface OwnPdfTools {
  check: (bytes: Uint8Array) => Promise<PdfCheck>;
  fill: (bytes: Uint8Array, boxes: FilledBox[]) => Promise<Uint8Array>;
  /** `end` goes on pages of its own behind it. */
  sign: (bytes: Uint8Array, marks: Mark[], end: Paper, signatures: SignedAs[]) => Promise<Uint8Array>;
}

export interface ClusterContext extends AccountContext {
  clusterId: string;
  role: Role;
}
