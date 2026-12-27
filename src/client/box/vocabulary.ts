import type { JobId, Urgency } from '../../shared/repairs.ts';

/*
 * What landlords type into the box, in English and Chinese. Rules only: what none of them fits becomes a search.
 */

export const PAID =
  /\b(?:paid|pays?|sent|gave|got|received|rent|deposited|transferred|venmoed|zelled)\b|[付交]了?|收到|房租|租金/i;
/** Money that nobody spent and that isn't rent, or a number that isn't money. Each has a place of its own. */
export const NOT_SPENT =
  /\b(?:owes?|charged?|raised?|deposits?|refund(?:s|ed)?|(?<!tax )returns?|returned|credits?(?! card)|income|sold|earned|quotes?|quoted|estimates?|offers?|bounced?|reversed|voided|code|password|pin|model|serial|zip)\b|\blate fees?\b|\brent\b.*\b(?:is|was|to)$|押金|退款|退货|收入|卖了|报价|估价|密码|[欠涨]/i;
export const LATE_FEE_PAID = /\bpaid\b.*\blate fees?\b/i;

/** Already done, so a due date next to it is only which bill it was. Somebody can also "get" a bill. */
export const DONE =
  /\b(?<!\b(?:be|get|getting|being)\s)(?:paid|sent|deposited|transferred|venmoed|zelled)\b|[付交]了/i;
/** A question is something to look for. */
const QUESTION =
  /^\s*(?:how|what|when|who|whose|where|which|why|did|does|has|is|are|was|were|do i|do we|should)\b|[?？]\s*$|吗|多少|几时|谁/i;
/** Turns what comes after it around. */
const NOT =
  /\b(?:not|never|cannot)\b|n['’]t\b|\b(?:did|has|have|does|is|was|wo|ca)nt\b|还没|没[付交搬有收]|未[付交]|不[付交搬]/i;
const LATE = /\blate\b(?!\s+fees?\b)|\bbehind\b|迟|拖欠/i;
/** Nothing that happened: a question, the opposite, or rent that isn't there. A repair can still be in it. */
export const isNoFact = (words: string): boolean =>
  QUESTION.test(words) || NOT.test(words) || (LATE.test(words) && !DONE.test(words));
export const isQuestion = (words: string): boolean => QUESTION.test(words);
/** Said about later. With an amount it's something to pay. */
export const LATER =
  /\b(?:will|going to|gonna|needs? to|ha(?:ve|s) to|must|should|plans? to|wants? to|promise[sd]?|coming|upcoming|expect(?:s|ed|ing)?|remember to|next (?:week|month|year))\b|[会得]付|打算|准备[付交]|下(?:周|个?月|星期)(?![一二三四五六日天])/i;

/** Enough without an amount. "Marcus rent" could also be a question. */
export const SURELY_PAID = /\bpaid\b|\brent\s+(?:from|came|arrived|is in)\b|[付交]了|收到/i;
export const withoutPaid = (words: string): string => words.replace(new RegExp(PAID.source, 'gi'), ' ');

export const DUE = /\bdue\b|到期|要[付交]/i;

/** Small words around who paid and how much. With anything else in it, a sentence isn't only about rent. */
const AROUND_RENT =
  /\b(?:paid|pays?|sent|gave|got|received|rent|the|for|from|his|her|their|in|full|of|me|us|we|i|is|has|just|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|20[2-4]\d|early|deposited|transferred|came|come|arrived|was|already|all|today|it|this|that|month|on|time|late|fee|finally|and|extra|more|another|rest|remaining|partial(?:ly)?|balance|back|some|part)\b|[付交]了?|收到了?|房租|租金|[给我的了]|[\s,.;:!，。’'-]/gi;
export const isOnlyRent = (rest: string): boolean => rest.replace(AROUND_RENT, '') === '';

const NOTICE = String.raw`(?:gave|sent|(?:handed|put) in)\s+(?:(?:me|us|her|his|their|a)\s+)?(?:\d+[- ]days?['’]?\s+)?notice`;
const GOING = String.raw`(?:(?:moved|moving|moves|move)\s+(?:out|away)|left|leaves|leave|leaving|gone)`;
const MOVE = new RegExp(
  String.raw`^(?:${NOTICE}(?:[\s,]+(?:and\s+)?)?)?(?:(?:(?:has|have|is|are|was|will|be|just|already|finally|wants? to|plans? to|going to|gonna)\s+)*${GOING}(?:\s+(?:of\s+)?(?:the|their|his|her)\s+(?:unit|apartment|apt|house|home|place|rental))?)?$|^(?:已经|要|会|打算|准备)?(?:搬[走出家]?了?|退租了?)$`,
  'i',
);
/** Whether that's all it says, without who, where, and when. "The left burner" and "left her keys" say something else. */
export const isMove = (rest: string): boolean => rest !== '' && MOVE.test(rest);
export const isNotice = (rest: string): boolean => new RegExp(String.raw`\b${NOTICE}\b`, 'i').test(rest);
export const saysGoing = (rest: string): boolean => new RegExp(String.raw`\b${GOING}\b`, 'i').test(rest);
/** After a name, as in "Elena left and the sink leaks". */
export const startsWithGoing = (rest: string): boolean =>
  new RegExp(String.raw`^(?:(?:has|is|just|already|finally)\s+)*${GOING}\b`, 'i').test(rest);
/** Somebody moves, whatever else the sentence says. */
export const MOVED_OUT = /\b(?:moved|moving|moves|move)\s+(?:out|away)\b|搬(?:走|出|家|了)|退租/i;
/** Somebody who hasn't left yet. */
export const WILL_MOVE =
  /\b(?:moving|moves|move)\s+(?:out|away)\b|\b(?:leave|leaves|leaving)\b|\bnotice\b|[要会]搬|打算搬|准备搬|搬[走出家](?!了)/i;

const CANT_WAIT =
  /\bno (?:heat|hot water|water|power|electricity|ac|a\/c|air)\b|\bgas (?:leaks?|smells?)\b|\bsmell\w* (?:like |of )?gas\b|\b(?:over)?flood\w*|\boverflow\w*|\bburst\b|\bsewage\b|\bspark(?:s|ing)\b|\bsmoke\b(?! (?:alarm|detector))|\bon fire\b|\blocked out\b|\bwon.?t lock\b|\bcarbon monoxide\b|没有?(?:热水|暖气|水|电)|煤气味|漏[煤天]|淹|着火|爆/i;
const CAN_WAIT =
  /\b(?:leak(?:s|ing|ed)?|drip(?:s|ping)?|broken?|broke|clogg?ed|clogs?|stuck|crack(?:s|ed)?|dead|jammed|loose|fell|chirp\w*|beep\w*|mold\w*|roach(?:es)?|mice|rats|ants|termites|fix|repair|replace|smells?)\b|\b(?:won.?t|doesn.?t|isn.?t|not|stopped|quit)\s+(?:work|start|turn|close|open|lock|drain|flush|heat|cool|run)(?:ing)?\b|\bneeds?\s+(?:an?|new|to be|fixing|repair\w*|work|paint\w*|some)\b|漏|坏|堵|发霉|蟑螂|老鼠|不[亮热冷转动]|[要该]修/i;

export const isBroken = (words: string): boolean => CANT_WAIT.test(words) || CAN_WAIT.test(words);

export const urgencyOf = (words: string): Urgency => (CANT_WAIT.test(words) ? 'urgent' : 'normal');

/** The first match wins. */
const JOB_WORDS: [JobId, RegExp][] = [
  ['water_heater_repair', /\bwater heater\b|\bhot water\b|热水/i],
  ['toilet', /\btoilets?\b|马桶/i],
  ['garage_door', /\bgarage\b|车库/i],
  [
    'appliance_repair',
    /\b(?:fridge|refrigerator|stove|oven|dishwasher|washer|dryer|microwave)\b|冰箱|炉|洗碗机|洗衣机|烘干机/i,
  ],
  ['ac_repair', /\b(?:ac|a\/c|hvac|heat(?:er|ing)?|furnace|thermostat|air condition\w*)\b|空调|暖气/i],
  ['faucet_sink', /\b(?:sinks?|faucets?|tap|disposal)\b|水槽|水龙头/i],
  ['drain', /\bdrains?\b|\bclog\w*|\bsewage\b|下水道|堵/i],
  ['pipe_leak', /\bpipes?\b|水管/i],
  ['fence', /\bfences?\b|\bgate\b|围栏|篱笆/i],
  ['roof_repair', /\broof\b|屋顶/i],
  ['gutter', /\bgutters?\b|檐沟/i],
  ['lock', /\block(?:s|ed)?\b|\bkeys?\b|锁|钥匙/i],
  ['window', /\bwindows?\b|\bscreens?\b|\bblinds?\b|窗/i],
  [
    'electrical',
    /\b(?:outlets?|lights?|switch(?:es)?|breaker|wiring|power|electric\w*|(?:smoke|carbon monoxide) (?:alarms?|detectors?))\b|插座|灯|电/i,
  ],
  ['door', /\bdoors?\b|门/i],
  ['pest', /\b(?:roach\w*|mice|mouse|rats?|ants?|bugs?|pests?|wasps?|termites?)\b|蟑螂|老鼠|蚂蚁|虫/i],
  ['yard_tree', /\b(?:trees?|yard|lawn|sprinklers?)\b|树|院子|草/i],
  ['floor', /\b(?:floors?|carpet|tiles?)\b|地板|地毯|瓷砖/i],
  ['walls_paint', /\b(?:walls?|paint|ceiling|drywall|mold)\b|墙|漆|天花板|霉/i],
];

export const jobIn = (words: string): JobId | null =>
  JOB_WORDS.find(([, pattern]) => pattern.test(words))?.[0] ?? null;

/** What somebody sells or does, so the words are the name of a store or a company. */
const COMPANIES = String.raw`(?:plumb(?:ing|ers?)|electric(?:al|ian)?|roofing|roofers?|landscap(?:ing|ers?)|mowing|services?|co|inc|llc|company|supply|hardware|store|market|guys?|pros?|handyman|depot|insurance (?:co|company|agency))\b`;
const BUSINESS = new RegExp(String.raw`\b${COMPANIES}|['’]s$|公司|店`, 'i');
/** "Johnson Plumbing" and "Johnson & Sons Roofing" are companies, whoever else is called Johnson. */
const COMPANY_NEXT = new RegExp(String.raw`^\s+(?:(?:&|and)\s+\w+\s+)?${COMPANIES}`, 'i');
const THINGS =
  /\b(?:blinds?|faucets?|toilets?|paint|mulch|lumber|screws?|parts?|mailbox|doors?|fridge|refrigerator|stove|dishwasher|washer|dryer|carpet|rugs?|ladder|doorknobs?|hinges?|towels?|curtains?|plants?|mowing)\b/i;

export const isCompanyNext = (words: string): boolean => COMPANY_NEXT.test(words);
export const isBusiness = (words: string): boolean => BUSINESS.test(words);
export const isThing = (words: string): boolean => THINGS.test(words);

/** Where landlords buy what they need. */
const STORES =
  /\b(?:home depot|lowe.?s|ace hardware|menards|harbor freight|sherwin|walmart|amazon|costco|target|tractor supply|ikea)\b/i;
export const isStore = (words: string): boolean => STORES.test(words);

/** Words for things that break or cost money. Alone, they are about that, and not about Water Street. */
export const EVERYDAY = new Set(
  `water gas power light lights lock key keys door doors window windows garage gate fence roof pool yard lawn garden
   tree trees wood stone brick rock paint blue red green white black brown gray grey yellow back front side rear main
   upper lower new old little store market bank fire bill floor kitchen bath`.split(/\s+/),
);
