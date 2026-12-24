import type { CategoryId } from './categories.ts';
import { toCents } from './money.ts';

interface Job {
  label: string;
  /** Where its cost usually goes on Schedule E. */
  category: CategoryId;
}

/** Kinds of work, narrow enough that what one landlord paid tells another something. */
export const JOBS = {
  faucet_sink: { label: 'Faucet or sink', category: 'repairs' },
  toilet: { label: 'Toilet', category: 'repairs' },
  drain: { label: 'Clogged drain', category: 'repairs' },
  pipe_leak: { label: 'Leaking pipe', category: 'repairs' },
  water_heater_repair: { label: 'Water heater, fixed', category: 'repairs' },
  water_heater_new: { label: 'Water heater, replaced', category: 'improvement' },
  ac_repair: { label: 'AC or heat, fixed', category: 'repairs' },
  ac_new: { label: 'AC or furnace, replaced', category: 'improvement' },
  electrical: { label: 'Outlets, lights, and wiring', category: 'repairs' },
  appliance_repair: { label: 'Appliance, fixed', category: 'repairs' },
  appliance_new: { label: 'Appliance, replaced', category: 'improvement' },
  lock: { label: 'Locks and keys', category: 'repairs' },
  door: { label: 'Doors', category: 'repairs' },
  garage_door: { label: 'Garage door', category: 'repairs' },
  window: { label: 'Windows and screens', category: 'repairs' },
  walls_paint: { label: 'Walls and paint', category: 'repairs' },
  floor: { label: 'Floors', category: 'repairs' },
  roof_repair: { label: 'Roof, fixed', category: 'repairs' },
  roof_new: { label: 'Roof, replaced', category: 'improvement' },
  gutter: { label: 'Gutters', category: 'cleaning_maintenance' },
  fence: { label: 'Fence', category: 'repairs' },
  yard_tree: { label: 'Yard and trees', category: 'cleaning_maintenance' },
  pest: { label: 'Pests', category: 'cleaning_maintenance' },
  cleaning: { label: 'Cleaning and hauling', category: 'cleaning_maintenance' },
} as const satisfies Record<string, Job>;

export type JobId = keyof typeof JOBS;

export const JOB_IDS = Object.keys(JOBS) as [JobId, ...JobId[]];

export const URGENCIES = ['urgent', 'normal', 'low'] as const;

export type Urgency = (typeof URGENCIES)[number];

export const REPAIR_STATUSES = ['new', 'scheduled', 'done'] as const;

export type RepairStatus = (typeof REPAIR_STATUSES)[number];

export interface Repair {
  id: string;
  clusterId: string;
  propertyId: string;
  unitId: string | null;
  /** The unit's name. Null when it is about the whole place. */
  unit: string | null;
  title: string;
  details: string | null;
  job: JobId | null;
  urgency: Urgency;
  status: RepairStatus;
  vendorId: string | null;
  vendor: string | null;
  scheduledOn: string | null;
  /** What time they come, in words. */
  arrival: string | null;
  quote: string | null;
  doneOn: string | null;
  /** What it cost, from its expense. Null when it isn't done, or cost nothing. */
  cost: string | null;
  expenseId: string | null;
  reportedBy: string | null;
  reportedContact: string | null;
  isFromSticker: boolean;
  /** A report from a sticker that nobody has answered yet. */
  isUnseen: boolean;
  photoCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Vendor {
  id: string;
  clusterId: string;
  name: string;
  trade: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  repairCount: number;
  createdAt: string;
  updatedAt: string;
}

/** What the owner wrote for whoever stands in the rental with water on the floor. */
export interface Shutoffs {
  waterShutoff: string | null;
  breaker: string | null;
  gasShutoff: string | null;
  emergencyPhone: string | null;
  emergencyNotes: string | null;
}

export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export type Weekday = (typeof WEEKDAYS)[number];

/** What people who live there ask about most. */
export interface EverydayWords {
  trashDay: Weekday | null;
  trashNotes: string | null;
  wifiName: string | null;
  wifiPassword: string | null;
  parking: string | null;
  howToPay: string | null;
}

export interface StickerWords extends Shutoffs, EverydayWords {}

export interface Sticker extends StickerWords {
  id: string;
  clusterId: string;
  propertyId: string;
  unitId: string | null;
  unit: string | null;
  /** What the QR code opens. */
  url: string;
  isOn: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Everything a stranger with the sticker can see. Nothing about the owner or the account. */
export interface ScannedSticker extends StickerWords {
  street: string;
  city: string;
  state: string;
  zip: string;
  unit: string | null;
}

export const MOST_REPORT_PHOTOS = 4;

/** Where to send each photo that goes with a report. */
export interface ReportReceived {
  photoUploads: string[];
}

/** Every number in the price book stands for at least this many landlords, not counting whoever asks. */
export const FEWEST_LANDLORDS = 5;

export interface PriceRange {
  /** The middle half of landlords paid between low and high. */
  low: string;
  typical: string;
  high: string;
}

export type Verdict = 'low' | 'fair' | 'high';

export interface PriceAnswer {
  job: JobId;
  /** The first three digits of the ZIP code. */
  area: string;
  /** Null while too few landlords have shared what they paid. */
  range: PriceRange | null;
  /** How the quote compares. Null without a quote or a range. */
  verdict: Verdict | null;
}

export function judge(quote: string, { low, high }: PriceRange): Verdict {
  if (toCents(quote) < toCents(low)) return 'low';
  return toCents(quote) > toCents(high) ? 'high' : 'fair';
}
