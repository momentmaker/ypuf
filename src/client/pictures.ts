import type { CategoryId } from '../shared/categories.ts';
import type { JobId, Repair, Vendor } from '../shared/repairs.ts';
import { jobIn } from './box/vocabulary.ts';
import type { ThingName } from './ui/thing-names.ts';

const OF_JOB: Record<JobId, ThingName> = {
  faucet_sink: 'sink',
  toilet: 'toilet',
  drain: 'sink',
  pipe_leak: 'pipe',
  water_heater_repair: 'tank',
  water_heater_new: 'tank',
  ac_repair: 'ac',
  ac_new: 'ac',
  electrical: 'bulb',
  appliance_repair: 'fridge',
  appliance_new: 'fridge',
  lock: 'padlock',
  door: 'door',
  garage_door: 'garage',
  window: 'window',
  walls_paint: 'paint',
  floor: 'boards',
  roof_repair: 'house',
  roof_new: 'house',
  gutter: 'house',
  fence: 'fence',
  yard_tree: 'tree',
  pest: 'bug',
  cleaning: 'broom',
};

const pictureIn = (words: string): ThingName | undefined => {
  const job = jobIn(words);
  return job ? OF_JOB[job] : undefined;
};

export const repairThing = ({ job, title }: Pick<Repair, 'job' | 'title'>): ThingName =>
  (job ? OF_JOB[job] : pictureIn(title)) ?? 'toolbox';

/** What people call themselves, which isn't what they fix. */
const TRADES: [ThingName, RegExp][] = [
  ['toolbox', /\bhandy\s?m[ae]n\b|杂工/i],
  ['sink', /\bplumb\w*|水管|管道/i],
  ['ac', /\b(?:cooling|refrigeration)\b/i],
  ['bulb', /\belectric\w*|电工/i],
  ['house', /\broof\w*|\bgutters?\b/i],
  ['tree', /\b(?:landscap\w*|mow\w*|garden\w*|arborist)\b|园艺/i],
  ['paint', /\bpaint\w*|油漆/i],
  ['broom', /\b(?:clean\w*|maids?|haul\w*|janitor\w*)\b|保洁|打扫/i],
  ['bug', /\bexterminat\w*|\bpest\b|除虫/i],
  ['padlock', /\blocksmith\w*/i],
];

const tradeIn = (words: string): ThingName | undefined =>
  TRADES.find(([, pattern]) => pattern.test(words))?.[0] ?? pictureIn(words);

export const vendorThing = ({ trade, name }: Pick<Vendor, 'trade' | 'name'>): ThingName =>
  (trade ? tradeIn(trade) : tradeIn(name)) ?? 'toolbox';

const OF_CATEGORY: Record<CategoryId, ThingName> = {
  advertising: 'sign',
  auto_travel: 'car',
  cleaning_maintenance: 'broom',
  commissions: 'sign',
  insurance: 'umbrella',
  legal_professional: 'papers',
  management_fees: 'keys',
  mortgage_interest: 'bank',
  vehicle_loan_interest: 'car',
  other_interest: 'bank',
  repairs: 'toolbox',
  supplies: 'bag',
  taxes: 'courthouse',
  utilities: 'bulb',
  other: 'receipt',
  principal: 'bank',
  improvement: 'house',
};

/** Work on the home itself. For anything else, a word such as "roof" is only part of a name. */
const IS_WORK: CategoryId[] = ['repairs', 'improvement', 'cleaning_maintenance', 'supplies'];

const DUES = /\bhoa\b|\bdues\b|物业/i;

/** For a bill or an expense. The words are whatever it's called. */
export function costThing(category: CategoryId, words: string): ThingName {
  if (category === 'other' && DUES.test(words)) return 'fence';
  return (IS_WORK.includes(category) ? pictureIn(words) : undefined) ?? OF_CATEGORY[category];
}
