import { t } from './translate.ts';

/**
 * Looks for wording in a rental ad that can break fair housing law. It knows common problem phrases, not the law,
 * so finding nothing never means that an ad is legal.
 *
 * What the phrases are based on, all checked 2026-12-24:
 * - The federal rule on ads, 24 CFR 100.75: no preference or limitation because of race, color, religion, sex,
 *   disability, having children, or national origin.
 * - Texas Property Code 301.022, which says the same.
 * - HUD's 1995 advertising memo (Achtenberg), for phrases that are and aren't a problem. HUD took it off its website,
 *   so the link goes to a copy at a city's human rights commission. It isn't on HUD's 2026 list of withdrawn guidance.
 *   It says "master bedroom", "family room", "quiet streets", and "walk to bus stop" are fine, so they aren't flagged.
 */

const AD_RULE = 'https://www.law.cornell.edu/cfr/text/24/100.75';
const HUD_MEMO = 'https://lfuchrc.org/Publications/Publisher-s%20Guide%20to%20Fair%20Housing.pdf';
const ACCOMMODATION_RULE = 'https://www.ecfr.gov/current/title-24/section-100.204';
const HUD_ANIMAL_MEMO =
  'https://www.hud.gov/sites/default/files/hudclips/documents/AS-Trainor-Enforcement-Guidance-Assessing-Requests-for-the-use-of-an-animal-as-a-reasonable-accommodation-under-the-fair-housing-act.pdf';
const OLDER_PERSONS_RULE = 'https://www.ecfr.gov/current/title-24/section-100.304';
const TEXAS_VOUCHERS = 'https://codes.findlaw.com/tx/local-government-code/loc-gov-t-sect-250-007/';

/** Shown wherever the check is. */
export const WORDING_NOTE = t`ypuf points out common wording that can break fair housing rules. It can’t tell you that a listing is legal. When in doubt, describe the place, not who should live there.`;

export interface WordingFlag {
  /** Where the words are in the text. */
  start: number;
  end: number;
  words: string;
  /** `change` is against the rules as written. `look` depends on something only the owner knows. */
  level: 'change' | 'look';
  why: string;
  instead: string;
  source: string;
}

type Rule = Omit<WordingFlag, 'start' | 'end' | 'words'> & { pattern: RegExp };

const GROUPS =
  'white|black|african(?:[ -]american)?|asian|hispanic|latin[oa]|mexican|puerto rican|chinese|indian|irish|italian|polish|arab|middle eastern|anglo';
const FAITHS = 'christian|catholic|protestant|mormon|jewish|jew|muslim|islamic|hindu|buddhist|atheist';
const PEOPLE =
  'famil(?:y|ies)|people|persons?|couples?|tenants?|renters?|residents?|applicants?|neighbou?rs?|neighbou?rhood|community|area';
const SUITS =
  '(?:perfect|ideal|great|best|suited|suitable|good) (?:for|to) (?:an? |the )?(?:young |mature |quiet |single |professional |working |retired )?';

const CHILDREN: Omit<Rule, 'pattern'> = {
  level: 'change',
  why: t`It turns away people with children. An ad can’t say no to children, limit them, or ask for adults, couples, or singles.`,
  instead: t`Describe the place: “Two bedrooms on a quiet street.”`,
  source: HUD_MEMO,
};
const DISABILITY: Omit<Rule, 'pattern'> = {
  level: 'change',
  why: t`It turns away people with disabilities.`,
  instead: t`Say what’s there: “Second floor, no elevator.” Renters can decide for themselves.`,
  source: HUD_MEMO,
};
const RELIGION: Omit<Rule, 'pattern'> = {
  level: 'change',
  why: t`It reads as a preference for people of one religion, or against them.`,
  instead: t`Leave it out. You can describe the building, such as “complex with a chapel.”`,
  source: HUD_MEMO,
};
const ORIGIN: Omit<Rule, 'pattern'> = {
  level: 'change',
  why: t`It describes people by race, color, or where they come from.`,
  instead: t`Leave it out. Describe the place or what’s nearby.`,
  source: HUD_MEMO,
};
const SEX: Omit<Rule, 'pattern'> = {
  level: 'change',
  why: t`It asks for renters of one sex.`,
  instead: t`Leave it out. Describe the place.`,
  source: AD_RULE,
};

const RULES: Rule[] = [
  {
    ...CHILDREN,
    pattern:
      /\b(?:no|not? suitable for|without|sin) (?:small |young )?(?:children|kids|child|teen(?:ager)?s|babies|infants|toddlers|niñ[oa]s)(?![\p{L}’'-])/iu,
  },
  {
    ...CHILDREN,
    pattern: /\b(?:adults?|couples|singles|professionals|married couples?|single professionals?)[ -]only\b/iu,
  },
  { ...CHILDREN, pattern: /\bsolo adultos\b/iu },
  {
    ...CHILDREN,
    pattern: new RegExp(
      `\\b${SUITS}(?:couples?|singles?|bachelors?|bachelorettes?|adults?|roommates?)\\b(?! apartment)`,
      'iu',
    ),
  },
  {
    ...CHILDREN,
    pattern: /\bmature (?:couples?|persons?|people|adults?|tenants?|renters?|individuals?)\b/iu,
  },
  { ...CHILDREN, pattern: /\bempty[ -]?nesters?\b/iu },
  {
    ...CHILDREN,
    pattern:
      /\b(?:max(?:imum)?(?: of)?|only|limit(?: of)?|up to) (?:\d|one|two|three) (?:children|child|kids?)\b/iu,
  },
  { ...CHILDREN, pattern: /\b(?:\d|one|two|three) (?:children|child|kids?) (?:max(?:imum)?|only|limit)\b/iu },

  { ...DISABILITY, pattern: /\bno wheel ?chairs?\b/iu },
  { ...DISABILITY, pattern: /\bable[ -]bodied\b/iu },
  {
    ...DISABILITY,
    pattern:
      /\b(?:no|not (?:suitable|suited|appropriate|good) for|unsuitable for) (?:the )?(?:disabled|handicapped|crippled|mentally ill|blind|deaf)\b/iu,
  },
  {
    ...DISABILITY,
    pattern: /\b(?:capable of |able to )?(?:live|living) independently\b|\bindependent living\b/iu,
  },
  { ...DISABILITY, pattern: /\b(?:physically fit|healthy) (?:tenants?|renters?|people|persons?|only)\b/iu },
  {
    ...DISABILITY,
    pattern: /\bno (?:service|assistance|guide) (?:animals?|dogs?)\b/iu,
    why: t`A trained service animal isn’t a pet. You have to allow one for a renter with a disability, even with a no-pets rule.`,
    instead: t`“No pets” is fine on its own.`,
    source: ACCOMMODATION_RULE,
  },

  {
    ...RELIGION,
    pattern: new RegExp(`\\b(?:${FAITHS}) (?:${PEOPLE}|homes?|households?|only|preferred)\\b`, 'iu'),
  },
  {
    ...RELIGION,
    pattern: /\bno (?:christians|catholics|protestants|mormons|jews|muslims|hindus|buddhists|atheists)\b/iu,
  },

  {
    ...ORIGIN,
    pattern: new RegExp(
      `\\b(?:${GROUPS}) (?:(?:${PEOPLE})\\b(?![ -](?:room|size))|only\\b|preferred\\b)`,
      'iu',
    ),
  },
  {
    ...ORIGIN,
    pattern:
      /\bno (?:whites|blacks|african[ -]americans|africans|asians|hispanics|latinos|mexicans|chinese|indians|irish|italians|arabs|immigrants|foreigners|refugees)\b/iu,
  },
  {
    ...ORIGIN,
    pattern:
      /\benglish[ -]?speak(?:ers?|ing)(?: (?:tenants?|renters?|people))? (?:only|preferred|required)\b|\bmust speak (?:good |fluent )?english\b/iu,
    why: t`Asking for a language can turn people away because of where they come from.`,
    instead: t`Leave it out.`,
  },

  { ...SEX, pattern: /\b(?:females?|males?|women|woman|men|ladies|gentlemen|girls|boys)[ -]only\b/iu },
  { ...SEX, pattern: /\bno (?:men|women|males|females|boys|girls)\b/iu },
  { ...SEX, pattern: /\bsolo (?:hombres|mujeres|damas|caballeros)\b/iu },
  { ...SEX, pattern: /\b(?:female|male) (?:tenants?|renters?|applicants?|professionals?|students?)\b/iu },

  {
    level: 'look',
    pattern: /\b(?:female|male) (?:room ?mates?|house ?mates?)\b/iu,
    why: t`This is only allowed when you’d share living space with them. A separate home can’t ask for one sex.`,
    instead: t`Leave it out unless you live there too.`,
    source: HUD_MEMO,
  },
  {
    level: 'look',
    pattern:
      /(?<!\d)(?:55|62)(?: ?\+| and (?:over|older|up))|\b(?:seniors?|retirees?|retired people)(?: citizens?)? (?:only|preferred|community|building|living)\b/iu,
    why: t`Only housing that qualifies as housing for older persons can say this. Most rentals don’t qualify.`,
    instead: t`Leave it out unless your building is set up and run as 55+ housing.`,
    source: OLDER_PERSONS_RULE,
  },
  {
    level: 'look',
    pattern: new RegExp(`\\b${SUITS}famil(?:y|ies)\\b|\\bfamily[ -](?:friendly|oriented)\\b`, 'iu'),
    why: t`It says who should live there, which can read as a preference.`,
    instead: t`Say what makes you think so: “Fenced yard, two blocks from the park.”`,
    source: AD_RULE,
  },
  {
    level: 'look',
    pattern: /\bno (?:emotional support|support|comfort|therapy) (?:animals?|dogs?|cats?)\b|\bno esas?\b/iu,
    why: t`Since May 2026, HUD acts only on trained animals, but a renter can still go to court over a support animal.`,
    instead: t`“No pets” is fine on its own. Handle requests one at a time.`,
    source: HUD_ANIMAL_MEMO,
  },
  {
    level: 'look',
    pattern:
      /\bno pets?(?: allowed)?[,.;:!]? ?(?:absolutely |with )?no exceptions\b|\babsolutely no (?:pets|animals)\b/iu,
    why: t`There is an exception: a renter with a disability can have a trained service animal.`,
    instead: t`“No pets.”`,
    source: ACCOMMODATION_RULE,
  },
  {
    level: 'look',
    pattern:
      /\bno (?:section ?8|(?:housing )?vouchers?|hud|housing assistance)\b|\b(?:(?:do )?not?|don[’']?t) (?:accept|take|accepting|taking) (?:section ?8|(?:housing |hud )?vouchers?|housing assistance)\b/iu,
    why: t`Texas lets you say this, though a city can protect veterans who use vouchers. Many other states and cities don’t allow it.`,
    instead: t`Leave it out, or check the rules where the home is.`,
    source: TEXAS_VOUCHERS,
  },
  {
    level: 'look',
    pattern:
      /\b(?:citizens|legal residents) only\b|\bmust be (?:an? )?(?:us |u\.s\. |american )?citizens?\b/iu,
    why: t`It can turn people away because of where they come from.`,
    instead: t`Leave it out. Ask every applicant for the same papers.`,
    source: AD_RULE,
  },
  {
    level: 'look',
    pattern: /\bhandicap(?:ped)?\b/iu,
    why: t`Describing what’s accessible is fine. The word itself puts many people off.`,
    instead: t`“Accessible”, or say what’s there: “ramp at the back door.”`,
    source: HUD_MEMO,
  },
];

/** The rules are written with single spaces, but people type two, or start a new line. */
function anySpacing(source: string): string {
  return source
    .replaceAll('[ -]?', '[\\s-]{0,4}')
    .replaceAll('[ -]', '[\\s-]{1,4}')
    .replaceAll(' ?', '\\s{0,4}')
    .replaceAll(' ', '\\s{1,4}');
}

const everywhere = RULES.map(({ pattern, ...rule }) => ({
  ...rule,
  pattern: new RegExp(anySpacing(pattern.source), `${pattern.flags}g`),
}));

export function checkWording(text: string): WordingFlag[] {
  const found = everywhere.flatMap(({ pattern, ...rule }) =>
    [...text.matchAll(pattern)].map((match) => ({
      start: match.index,
      end: match.index + match[0].length,
      words: match[0],
      ...rule,
    })),
  );
  const inOrder = found.toSorted((a, b) => a.start - b.start || b.end - a.end);
  return inOrder.filter((flag, i) => !inOrder.slice(0, i).some((earlier) => flag.start < earlier.end));
}
