import type { CategoryId } from './categories.ts';

/** Words landlords use, and the tax line they usually mean. The first match wins. */
const USUAL_WORDS: [CategoryId, RegExp][] = [
  [
    'legal_professional',
    /\b(attorney|lawyer|legal|evict\w*|cpa|accountant|bookkeep\w*|tax (prep\w*|return)|protest)\b/i,
  ],
  ['repairs', /\b(repair\w*|fix\w*|handyman|leak\w*|clog\w*|unclog\w*|patch\w*|broken)\b/i],
  ['principal', /\bprincipal\b/i],
  ['vehicle_loan_interest', /\b(car|truck|vehicle|auto) loan\b/i],
  ['mortgage_interest', /\bmortgage\b/i],
  ['other_interest', /\b(interest|heloc)\b/i],
  ['insurance', /\b(insurance|premium|umbrella)\b/i],
  [
    'improvement',
    /\b(new (roof|hvac|furnace|floor\w*|windows?|deck|fence|kitchen|bath\w*)|remodel\w*|renovat\w*|addition|water heater|roof replacement)\b/i,
  ],
  ['advertising', /\b(advert\w*|ads?|zillow|listing|yard sign|signs?|photos)\b/i],
  ['auto_travel', /\b(mileage|miles|parking|tolls?|flight|hotel)\b/i],
  [
    'cleaning_maintenance',
    /\b(clean\w*|lawn|mow\w*|yard|landscap\w*|pool|pest|exterminat\w*|gutters?|snow|maintenance|tune[- ]?up)\b/i,
  ],
  ['commissions', /\b(commission|leasing (fee|agent)|locator)\b/i],
  ['management_fees', /\b(manager|management|software|subscription)\b/i],
  ['repairs', /\b(plumb\w*|electrician|paint\w*|drywall|hvac|roof\w*|appliance repair)\b/i],
  [
    'supplies',
    /\b(suppl(y|ies)|filters?|bulbs?|batter(y|ies)|keys?|locks?|tools?|smoke alarms?|detectors?)\b/i,
  ],
  ['taxes', /\btax(es)?\b/i],
  ['utilities', /\b(utilit(y|ies)|water|sewer|electric\w*|power|gas|trash|garbage|internet|wifi)\b/i],
  ['other', /\b(hoa|dues|license|permit|registration|bank fee|postage)\b/i],
];

/** Null when the words don't say. */
export function guessCategory(words: string): CategoryId | null {
  return USUAL_WORDS.find(([, pattern]) => pattern.test(words))?.[0] ?? null;
}
