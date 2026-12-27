import type { JobId, Urgency } from '../../shared/repairs.ts';

/*
 * What landlords type into the box, in English and Chinese. Rules only: what none of them fits becomes a search.
 */

export const PAID =
  /\b(?:paid|pays?|sent|gave|got|received|rent|deposited|transferred|venmoed|zelled)\b|[付交]了?|收到|房租|租金/i;
/** Money that nobody spent and that isn't rent, or a number that isn't money. Each has a place of its own. */
export const NOT_SPENT =
  /\b(?:owes?|charged?|raised?|deposits?|refund(?:s|ed)?|returned|code|password|pin|model|serial|zip)\b|\blate fees?\b|押金|退款|密码|[欠涨]/i;
export const LATE_FEE_PAID = /\bpaid\b.*\blate fees?\b/i;

export const DUE = /\bdue\b|到期|要[付交]/i;

const NOT_THINGS = String.raw`(?!\s+(?:an?|the|his|her|their|its|me|us|my|some|behind|early|late)\b)`;
export const MOVES = new RegExp(
  String.raw`\b(?:moved|moving|moves|move)\s+(?:out|away)\b|\b(?:left|leaves|leaving)\b${NOT_THINGS}|搬(?:走|出|家|了)|退租`,
  'i',
);
/** Somebody who hasn't left yet. */
export const WILL_MOVE = /\b(?:moving|moves|move|leaves|leaving)\b|[要会]搬|打算搬|准备搬|搬[走出家](?!了)/i;

const CANT_WAIT =
  /\bno (?:heat|hot water|water|power|electricity|ac|a\/c|air)\b|\bgas (?:leaks?|smells?)\b|\bsmell\w* (?:like |of )?gas\b|\bflood\w*|\bburst\b|\bsewage\b|\bspark(?:s|ing)\b|\bsmoke\b(?! (?:alarm|detector))|\bon fire\b|\blocked out\b|\bwon.?t lock\b|\bcarbon monoxide\b|没有?(?:热水|暖气|水|电)|煤气味|漏[煤天]|淹|着火|爆/i;
const CAN_WAIT =
  /\b(?:leak(?:s|ing|ed)?|drip(?:s|ping)?|broken?|broke|clogg?ed|clogs?|stuck|crack(?:s|ed)?|dead|chirp\w*|mold\w*|roach(?:es)?|mice|rats|ants|termites|fix|repair|replace|smells?)\b|\b(?:won.?t|doesn.?t|isn.?t|not|stopped|quit)\s+(?:work|start|turn|close|open|lock|drain|flush|heat|cool|run)(?:ing)?\b|\bneeds?\s+(?:an?|new|to be|fixing|repair\w*|work|paint\w*|some)\b|漏|坏|堵|发霉|蟑螂|老鼠|不[亮热冷转动]|[要该]修/i;

export const isBroken = (words: string): boolean => CANT_WAIT.test(words) || CAN_WAIT.test(words);

export const urgencyOf = (words: string): Urgency => (CANT_WAIT.test(words) ? 'urgent' : 'normal');

/** The first match wins. */
const JOB_WORDS: [JobId, RegExp][] = [
  ['water_heater_repair', /\bwater heater\b|\bhot water\b|热水/i],
  ['toilet', /\btoilets?\b|马桶/i],
  ['garage_door', /\bgarage\b|车库/i],
  ['ac_repair', /\b(?:ac|a\/c|hvac|heat(?:er|ing)?|furnace|thermostat|air condition\w*)\b|空调|暖气/i],
  ['faucet_sink', /\b(?:sinks?|faucets?|tap|disposal)\b|水槽|水龙头/i],
  ['drain', /\bdrains?\b|\bclog\w*|\bsewage\b|下水道|堵/i],
  ['pipe_leak', /\bpipes?\b|水管/i],
  ['roof_repair', /\broof\b|屋顶/i],
  ['gutter', /\bgutters?\b|檐沟/i],
  ['lock', /\block(?:s|ed)?\b|\bkeys?\b|锁|钥匙/i],
  ['window', /\bwindows?\b|\bscreens?\b|\bblinds?\b|窗/i],
  [
    'appliance_repair',
    /\b(?:fridge|refrigerator|stove|oven|dishwasher|washer|dryer|microwave)\b|冰箱|炉|洗碗机|洗衣机|烘干机/i,
  ],
  ['electrical', /\b(?:outlets?|lights?|switch(?:es)?|breaker|wiring|power|electric\w*)\b|插座|灯|电/i],
  ['door', /\bdoors?\b|门/i],
  ['fence', /\bfences?\b|\bgate\b|围栏|篱笆/i],
  ['pest', /\b(?:roach\w*|mice|mouse|rats?|ants?|bugs?|pests?|wasps?|termites?)\b|蟑螂|老鼠|蚂蚁|虫/i],
  ['yard_tree', /\b(?:trees?|yard|lawn|sprinklers?)\b|树|院子|草/i],
  ['floor', /\b(?:floors?|carpet|tiles?)\b|地板|地毯|瓷砖/i],
  ['walls_paint', /\b(?:walls?|paint|ceiling|drywall|mold)\b|墙|漆|天花板|霉/i],
];

export const jobIn = (words: string): JobId | null =>
  JOB_WORDS.find(([, pattern]) => pattern.test(words))?.[0] ?? null;

/** What somebody sells or does, so the words are the name of a store or a company. */
const BUSINESS =
  /\b(?:plumb(?:ing|ers?)|electric(?:al|ian)?|roofing|roofers?|landscap(?:ing|ers?)|services?|co|inc|llc|company|supply|hardware|store|market|guys?|pros?|handyman|depot|insurance (?:co|company|agency))\b|['’]s$|公司|店/i;
const THINGS =
  /\b(?:blinds?|faucets?|toilets?|paint|mulch|lumber|screws?|parts?|mailbox|doors?|fridge|refrigerator|stove|dishwasher|washer|dryer|carpet|rugs?|ladder|doorknobs?|hinges?|towels?|curtains?|plants?|mowing)\b/i;

export const isBusiness = (words: string): boolean => BUSINESS.test(words);
export const isThing = (words: string): boolean => THINGS.test(words);

/** Where landlords buy what they need. */
const STORES =
  /\b(?:home depot|lowe.?s|ace hardware|menards|harbor freight|sherwin|walmart|amazon|costco|target|tractor supply|ikea)\b/i;
export const isStore = (words: string): boolean => STORES.test(words);
