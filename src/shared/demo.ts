import { t } from './translate.ts';

/** Where the demo leaves off, and where it is. */
export const REAL_URL = 'https://ypuf.com';
export const DEMO_URL = 'https://demo.ypuf.com';

/** What a visitor can ask the demo's scripted AI. */
export const DEMO_ASKS = {
  week: t`What needs me this week?`,
  sink: t`Priya’s sink leaks. Get it handled.`,
  bank: t`Go through my bank lines.`,
  receipt: t`There’s a receipt in the pile. File it.`,
  deposit: t`Tom moved out. What do I do about his deposit?`,
  proof: t`Marcus still hasn’t paid. What would a judge ask me?`,
  applied: t`Who applied for Unit C?`,
  move_in: t`Mia Torres takes Unit C. What’s left before move-in?`,
  rules: t`What can you do without asking me?`,
  listing: t`Get the ad for Unit C ready to post.`,
  quote: t`Is the water heater quote fair?`,
  renewal: t`Dana and Lee’s lease ends soon. Offer them another year.`,
  freeze: t`Is a hard freeze coming? Who has to know?`,
  county: t`Is the county charging me too much?`,
  taxes: t`Get me ready for tax time.`,
  monday: t`How did my week go? Email me that on Mondays.`,
  year: t`How did my whole year go?`,
} as const;

export type DemoAskId = keyof typeof DEMO_ASKS;

export const DEMO_ASK_IDS = Object.keys(DEMO_ASKS) as [DemoAskId, ...DemoAskId[]];

export interface DemoStep {
  /** The operation it ran, by the name every AI sees. */
  tool: string;
  words: string;
}

export interface DemoAnswer {
  steps: DemoStep[];
  says: string;
  /** Where to see what it did, or to say yes. */
  next: { to: string; label: string } | null;
  /** It waits for the visitor's yes, and nothing has gone out. */
  isWaiting: boolean;
}

/** What anyone may know about this ypuf before they sign in. */
export interface Site {
  isDemo: boolean;
  /** Anyone may make an account here. */
  isOpen: boolean;
  /** Not yet, but strangers can ask to be told when they may. */
  isOpeningSoon: boolean;
  contactEmail: string | null;
  /** Where anyone can read the code. */
  sourceUrl: string | null;
  /** Who the privacy policy and the terms name. Null when this ypuf has neither. */
  runBy: string | null;
  /** The state whose law the terms follow. */
  lawOf: string | null;
  /** People may have their receipts read by Claude here. */
  readsReceipts: boolean;
  /** Whether it can ask RentCast what others ask for rent. */
  looksUpRents: boolean;
}
