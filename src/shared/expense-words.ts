import type { CategoryId } from './categories.ts';

/** Words landlords use, and the tax line they usually mean. The first match wins. */
const USUAL_WORDS: [CategoryId, RegExp][] = [
  [
    'legal_professional',
    /\b(attorney|lawyer|legal|evict\w*|cpa|accountant|bookkeep\w*|tax (prep\w*|return)|protest)\b|律师|会计/i,
  ],
  [
    'repairs',
    /\b(repair\w*|fix\w*|handyman|leak\w*|clog\w*|unclog\w*|patch\w*|broken|repaint\w*)\b|(?<![装翻])修/i,
  ],
  ['principal', /\bprincipal\b/i],
  ['vehicle_loan_interest', /\b(car|truck|vehicle|auto) loan\b/i],
  ['mortgage_interest', /\bmortgage\b|房贷/i],
  ['other_interest', /\b(interest|heloc)\b/i],
  ['insurance', /\b(insurance|premium|umbrella)\b|保险/i],
  [
    'improvement',
    /\b(new (roof|hvac|furnace|floor\w*|windows?|deck|fence|kitchen|bath\w*)|remodel\w*|renovat\w*|addition|water heater|roof replacement)\b|装修|翻修|翻新|改造/i,
  ],
  ['advertising', /\b(advert\w*|ads?|zillow|listing|yard sign|signs?|photos)\b|广告/i],
  ['auto_travel', /\b(mileage|miles|parking|tolls?|flight|hotel)\b/i],
  [
    'cleaning_maintenance',
    /\b(clean\w*|lawn|mow\w*|yard|landscap\w*|pool|pest|exterminat\w*|gutters?|snow|maintenance|tune[- ]?up)\b|打扫|清洁|保洁|割草|除草|除虫/i,
  ],
  ['commissions', /\b(commission|leasing (fee|agent)|locator)\b/i],
  ['management_fees', /\b(manager|management|software|subscription)\b/i],
  [
    'repairs',
    /\b(plumb\w*|electrician|paint\w*|drywall|hvac|roof\w*|appliance repair|locksmith|re-?key\w*)\b|水管工|电工|油漆工/i,
  ],
  [
    'supplies',
    /\b(suppl(y|ies)|filters?|(light ?)?bulbs?|batter(y|ies)|keys?|locks?|tools?|smoke alarms?|detectors?)\b|灯泡|电池|钥匙|锁|滤网|油漆|工具/i,
  ],
  ['taxes', /\btax(es)?\b|房产税|地税/i],
  [
    'utilities',
    /\b(utilit(y|ies)|water|sewer|electric\w*|power|gas|trash|garbage|internet|wifi)\b|水费|电费|煤气|燃气|垃圾|网费/i,
  ],
  ['other', /\b(hoa|dues|license|permit|registration|bank fee|postage)\b|物业费/i],
];

/** Null when the words don't say. */
export function guessCategory(words: string): CategoryId | null {
  return USUAL_WORDS.find(([, pattern]) => pattern.test(words))?.[0] ?? null;
}
