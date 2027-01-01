import type { AiChange } from '../shared/ai-changes.ts';
import type {
  AboutApplicant,
  AboutGroup,
  AdTerms,
  Application,
  ApplicationDetail,
  MyApplication,
  ScannedSign,
} from '../shared/applying.ts';
import type { BillComparison } from '../shared/bill-changes.ts';
import type { DemoAnswer, DemoAskId, Site } from '../shared/demo.ts';
import type { Earnings } from '../shared/earnings.ts';
import type { Equipment, RepairDetail } from '../shared/equipment.ts';
import type { Home } from '../shared/home.ts';
import type { DueMessage, HouseRules } from '../shared/house-rules.ts';
import type { LeaseRead } from '../shared/lease-reading.ts';
import type { OwnPaper, OwnPaperDetail } from '../shared/own-papers.ts';
import type { PreparedPacket } from '../shared/packet.ts';
import type { PaperShelf, WrittenPaper } from '../shared/papers/shelf.ts';
import type { PlaybookListing } from '../shared/playbook.ts';
import type { Proof, ProofGap } from '../shared/proof.ts';
import type { ReceiptReading } from '../shared/receipt-reading.ts';
import type {
  Account,
  ActivityEntry,
  Agent,
  Approval,
  ApprovalDetail,
  Backup,
  BackupLook,
  BankLineList,
  Bill,
  DeletedFile,
  DraftList,
  ExpenseList,
  ExpenseName,
  FileKind,
  FileRecord,
  FilesToCome,
  Habits,
  Inbox,
  Lease,
  LeaseDetail,
  ListedFile,
  ListingDetail,
  MemberList,
  Moment,
  Owner,
  PostingPackage,
  Property,
  PropertyWithOwners,
  RentReceived,
  UploadLink,
  YearSummary,
} from '../shared/records.ts';
import type { RentAdvice } from '../shared/rents.ts';
import type { Advice, WorkOnBuilding } from '../shared/repair-or-improvement.ts';
import type {
  JobId,
  PriceAnswer,
  Repair,
  ReportReceived,
  ScannedSticker,
  Sticker,
  Vendor,
} from '../shared/repairs.ts';
import type { WeekReport } from '../shared/report.ts';
import type { SearchResult } from '../shared/search.ts';
import type { PaperToSign, Signing, SigningDetail, Strokes } from '../shared/signing.ts';
import type { TaxWorksheet } from '../shared/tax-time.ts';
import type { CountyHome, PropertyTaxes, PublicCheck, PublicHome, TaxOverview } from '../shared/taxes.ts';
import { pageLocale, plural, say, t } from '../shared/translate.ts';
import type { LocalWeather } from '../shared/weather.ts';
import type { YearInReview } from '../shared/year.ts';
import type { YearEndCheck } from '../shared/year-end.ts';

/** What each read returns. Every other operation is a change. */
export interface Reads {
  get_account: Account;
  get_home: Home;
  get_report: WeekReport;
  get_year: YearInReview;
  get_weather: LocalWeather[];
  preview_messages: DueMessage[];
  get_property: PropertyWithOwners;
  list_properties: Property[];
  list_expenses: ExpenseList;
  summarize_expenses: YearSummary;
  list_expense_names: ExpenseName[];
  get_tax_worksheet: TaxWorksheet;
  check_tax_year: YearEndCheck[];
  advise_on_work: Advice & { building: WorkOnBuilding | null };
  get_house_rules: HouseRules;
  get_habits: Habits;
  list_bills: Bill[];
  compare_bills: BillComparison;
  get_earnings: Earnings;
  search: SearchResult;
  list_ai_changes: AiChange[];
  list_leases: Lease[];
  get_lease: LeaseDetail;
  get_proof: { proof: Proof; gaps: ProofGap[]; page: string };
  compare_rent: RentAdvice;
  list_papers: PaperShelf;
  list_own_papers: OwnPaper[];
  get_own_paper: OwnPaperDetail;
  list_signings: Signing[];
  get_signing: SigningDetail;
  write_paper: WrittenPaper;
  summarize_rent: RentReceived;
  list_bank_lines: BankLineList;
  list_files: ListedFile[];
  list_deleted_files: DeletedFile[];
  get_approval: ApprovalDetail;
  list_approvals: Approval[];
  list_members: MemberList;
  list_owners: Owner[];
  list_agents: Agent[];
  list_activity: ActivityEntry[];
  list_drafts: DraftList;
  list_tax_cases: TaxOverview;
  get_tax_case: PropertyTaxes;
  get_protest_packet: PreparedPacket;
  find_county_record: CountyHome[];
  look_up_address: PublicHome[];
  get_backup: { backup: Backup | null };
  look_at_backup: BackupLook;
  list_files_to_come: FilesToCome;
  list_repairs: Repair[];
  get_repair: RepairDetail;
  list_equipment: Equipment[];
  list_vendors: Vendor[];
  list_stickers: Sticker[];
  look_up_price: PriceAnswer;
  list_listings: ListingDetail[];
  get_listing: ListingDetail;
  get_posting_package: PostingPackage;
  list_playbooks: PlaybookListing[];
  list_applications: Application[];
  get_application: ApplicationDetail;
  get_inbox: Inbox;
  get_receipt_reading: { reading: ReceiptReading | null };
  get_notifications: { publicKey: string; isOn: boolean };
}

export type Input = Record<string, unknown>;

export class ApiError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

const UNREACHABLE = new ApiError('unreachable', t`Can’t reach ypuf. Check your connection and try again.`);

interface ProblemReport {
  code?: string;
  message?: string;
}

/** What is wrong with a form comes as a list with marks and the names of its fields. The first line says it. */
const withoutMarks = (message: string): string => /^✖ (.+)/.exec(message)?.[1] ?? message;

/** Our own answers wrap the problem in `error`. The sign-in library's don't. */
function readProblem(body: unknown): ProblemReport {
  const report = (body ?? {}) as ProblemReport & { error?: ProblemReport };
  return report.error ?? report;
}

function tooManyTries(seconds: string | null): ApiError {
  const wait = Number(seconds) > 0 ? plural(Number(seconds), 'second') : t`a minute`;
  return new ApiError('too_many_tries', t`Too many tries. Wait ${wait}, then try again.`);
}

async function send<Result>(url: string, init: RequestInit): Promise<Result> {
  const headers = { ...init.headers, 'accept-language': pageLocale() };
  const response = await fetch(url, { ...init, headers }).catch(() => {
    throw init.signal?.aborted ? new ApiError('timeout', UNREACHABLE.message) : UNREACHABLE;
  });
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body as Result;
  if (response.status === 429) throw tooManyTries(response.headers.get('X-Retry-After'));
  const { code, message } = readProblem(body);
  throw new ApiError(
    code ?? 'internal',
    message ? say(withoutMarks(message)) : t`Something went wrong on our side. Try again in a minute.`,
  );
}

function postJson<Result>(url: string, body: unknown, signal?: AbortSignal): Promise<Result> {
  return send(url, {
    ...(signal && { signal }),
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function op<Result = { id: string }>(
  name: string,
  input: Input = {},
  signal?: AbortSignal,
): Promise<Result> {
  return postJson(`/api/op/${name}`, input, signal);
}

export const readSite = (): Promise<Site> => send('/api/site', {});

/** For visitors without an account. */
export function checkAddress(
  question: { street: string; zip: string } | { county: string; account: string },
): Promise<PublicCheck> {
  return postJson('/api/check', question);
}

export interface ReminderList {
  homes: string[];
  wantsOpening: boolean;
}

interface ReminderRequest {
  email: string;
  home?: { county: string; account: string };
  wantsOpening: boolean;
}

/** For people without an account who want to hear from us once. `id` comes from the link in their email. */
export const reminders = {
  ask: (request: ReminderRequest) => postJson<{ ok: true }>('/api/reminders', request),
  open: (id: string) => postJson<ReminderList>(`/api/reminders/${encodeURIComponent(id)}`, {}),
  drop: (id: string) => send(`/api/reminders/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

export interface UploadOptions {
  clusterId: string;
  kind: FileKind;
  propertyId?: string;
  expenseId?: string;
  leaseId?: string;
  moment?: Moment;
  room?: string;
  repairId?: string;
}

/** A link that takes one file, once, within the hour. */
export async function askForUpload(
  file: { name: string; size: number },
  options: UploadOptions,
  signal?: AbortSignal,
): Promise<UploadLink> {
  const about = { name: file.name.slice(0, 200) || options.kind, ...options };
  const link = await op<UploadLink>('create_upload', about, signal);
  if (file.size > link.maxBytes) {
    throw new ApiError(
      'invalid_input',
      t`“${file.name}” is too big. Files can be up to ${link.maxBytes / 1024 ** 2} MB.`,
    );
  }
  return link;
}

export const sendTo = (uploadUrl: string, file: Blob, signal?: AbortSignal): Promise<FileRecord> =>
  send(uploadUrl, { method: 'PUT', body: file, ...(signal && { signal }) });

/** Has the pages of a signed lease read. Nothing of it is stored. */
export function readLease(pages: readonly Blob[]): Promise<LeaseRead> {
  const form = new FormData();
  for (const page of pages) form.append('page', page, 'page.jpg');
  return send('/api/leases/read', { method: 'POST', body: form });
}

/** Files whose records came back with a backup. Their bytes come from this device, or from the owner's bucket. */
export const comingFile = {
  send: (id: string, bytes: Blob) => send(`/api/files/${id}`, { method: 'PUT', body: bytes }),
  fetch: (id: string) => postJson(`/api/files/${id}/fetch`, {}),
};

export interface Report {
  title: string;
  job?: JobId;
  details?: string;
  isUrgent: boolean;
  name?: string;
  contact?: string;
}

const scanned = (token: string) => `/api/unit/${encodeURIComponent(token)}`;

/** For whoever scans the sticker inside a rental. They don't sign in. */
export const sticker = {
  read: (token: string) => send<ScannedSticker>(scanned(token), {}),
  photo: (token: string, photoId: string) => `${scanned(token)}/photos/${photoId}`,

  /** Resolves to how many photos didn't make it. By then the report itself has gone through. */
  async report(token: string, report: Report, photos: Blob[]): Promise<number> {
    const { photoUploads } = await postJson<ReportReceived>(`${scanned(token)}/reports`, {
      ...report,
      photos: photos.length,
    });
    const sent = await Promise.allSettled(
      photoUploads.map((url, i) => send(url, { method: 'PUT', body: photos[i] ?? null })),
    );
    return sent.filter(({ status }) => status === 'rejected').length;
  },
};

/** What one adult sends. */
export interface MyPart {
  name: string;
  email: string;
  phone: string;
  about: AboutApplicant;
  signature: string;
  consentVersion: string;
}

const signAt = (code: string) => `/api/home/${encodeURIComponent(code)}`;

/** For whoever scans the sign in the yard. They don't sign in. */
export const yardSign = {
  read: (code: string) => send<ScannedSign>(signAt(code), {}),
  photo: (code: string, photoId: string) => `${signAt(code)}/photos/${photoId}`,
  /** `token` is their link afterwards. It comes from here, so that sending twice makes one application. */
  apply: (
    code: string,
    listingId: string,
    application: { token: string; me: MyPart; seen: AdTerms; group: AboutGroup; others: string[] },
  ) => postJson<MyApplication>(`${signAt(code)}/${encodeURIComponent(listingId)}`, application),
};

const applied = (token: string) => `/api/application/${encodeURIComponent(token)}`;

/** For whoever applied, or applies together with somebody. */
export const myApplication = {
  read: (token: string) => send<MyApplication>(applied(token), {}),
  /** `own` is their link afterwards, because whoever passed this one on still has it. */
  finish: (token: string, own: string, me: MyPart) =>
    postJson<MyApplication>(applied(token), { token: own, me }),
  takeBack: (token: string) => send<MyApplication>(applied(token), { method: 'DELETE' }),
};

export interface Signature {
  name: string;
  /** Null when they only typed their name. */
  strokes: Strokes | null;
  consentVersion: string;
  /** What the walk-through misses. Only for a tenant. */
  note?: string;
  /** Where their deposit goes. Only for a tenant who moved out. */
  newAddress?: string;
  /** Only for a tenant, when EPA's booklet about lead came along. */
  hasOpenedBooklet?: true;
}

const toSign = (token: string) => `/api/sign/${encodeURIComponent(token)}`;

/** For whoever got a link to sign a paper. They don't sign in. */
export const paperLink = {
  read: (token: string) => send<PaperToSign>(toSign(token), {}),
  sign: (token: string, signature: Signature) => postJson<PaperToSign>(toSign(token), signature),
  decline: (token: string, reason: string) => postJson<PaperToSign>(`${toSign(token)}/no`, { reason }),
  /** The owner's own PDF, the way everyone reads it before they sign. */
  sentPdf: (token: string) => `${toSign(token)}/sent.pdf`,
  pdf: (token: string) => `${toSign(token)}/paper.pdf`,
  photo: (token: string, photoId: string) => `${toSign(token)}/photos/${photoId}`,
};

interface Redirect {
  redirect?: boolean;
  url?: string;
}

export const auth = {
  /** From a home-screen icon, the email has only the code, because a link would open somewhere else. */
  sendCode: (email: string, isFromIcon = false) =>
    postJson(`/api/auth/email-otp/send-verification-otp${isFromIcon ? '?from=icon' : ''}`, {
      email,
      type: 'sign-in',
    }),

  /** `agentRequest` is the signed query an agent's connection arrived with. The answer says where to go on. */
  signIn: (email: string, otp: string, agentRequest: string | null) =>
    postJson<Redirect>('/api/auth/sign-in/email-otp', {
      email,
      otp,
      ...(agentRequest ? { oauth_query: agentRequest } : {}),
    }),

  signOut: () => postJson('/api/auth/sign-out', {}),

  rename: (name: string) => postJson('/api/auth/update-user', { name }),

  agentName: (clientId: string) =>
    send<{ client_name?: string }>(
      `/api/auth/oauth2/public-client?${new URLSearchParams({ client_id: clientId })}`,
      {},
    ),

  answerAgent: (accept: boolean, agentRequest: string) =>
    postJson<Redirect>('/api/auth/oauth2/consent', { accept, oauth_query: agentRequest }),
};

export const demo = {
  /** `agentRequest` is the signed query an agent's connection arrived with. The answer says where to go on. */
  open: (agentRequest: string | null) =>
    postJson<{ url: string | null }>('/api/demo', agentRequest ? { oauth_query: agentRequest } : {}),

  ask: (ask: DemoAskId) => postJson<DemoAnswer>('/api/demo/ask', { ask }),
};
