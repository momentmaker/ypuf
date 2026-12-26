import { monthName } from './dates.ts';
import type { SignedPaper } from './signing.ts';

/** Paint with lead in it was banned for homes that year. */
const LEAD_YEAR = 1978;

/** EPA's page with the booklet in English, eleven other languages, and a layout for printing. */
export const EPA_PAGE = 'https://www.epa.gov/lead/protect-your-family-lead-your-home-real-estate-disclosure';

export const BOOKLET_TITLE = 'Protect Your Family From Lead in Your Home';

/**
 * The newest edition of EPA's booklet, by year and month. The file is in public/lead, exactly as EPA made it, which it
 * allows. Older ones stay there for papers that went out with them. `pnpm laws check` notices when EPA has a new one.
 */
export const LEAD_BOOKLET = '2026-01';

export const bookletPath = (edition: string): string => `/lead/protect-your-family-${edition}.pdf`;

/** Such as "January 2026". */
export const editionWords = (edition: string): string =>
  `${monthName(Number(edition.slice(5)) - 1)} ${edition.slice(0, 4)}`;

/** Also when nobody knows how old it is. */
export const mayHaveLead = ({ yearBuilt }: { yearBuilt: number | null }): boolean =>
  yearBuilt === null || yearBuilt < LEAD_YEAR;

interface Named {
  paper: SignedPaper;
  title: string;
}

const LEASE = /\b(lease|rental agreement)\b/i;
const GOES_WITH_ONE = /addendum|amendment|renewal|extension|guarant/i;
/** Between the parts of a name such as "Residential lease and addendum" or "Lease with pet addendum". */
const BETWEEN = /\b(?:and|with|plus|including)\b|[,&+(]/i;

/** The owner's own PDF counts as a lease when they called it one, whatever else is in it. */
export const isLeasePaper = ({ paper, title }: Named): boolean =>
  paper === 'lease' ||
  (paper === 'own' && title.split(BETWEEN).some((part) => LEASE.test(part) && !GOES_WITH_ONE.test(part)));

/** Whether an owner's PDF could be the lease of an older home, and ypuf can't tell by its name. */
export const mayBeLease = (title: string, home: { yearBuilt: number | null }): boolean =>
  mayHaveLead(home) && !LEASE.test(title);

/** 40 CFR 745.113(c) */
export const KEEP_LEAD_PAGE =
  'The law wants you to keep a signed page about lead for 3 years from the first day of the lease. Make sure you have a copy.';

/** The edition that tenants need in hand before they sign this. Null when they don't need it. 40 CFR 745.107 */
export const bookletFor = (paper: Named, home: { yearBuilt: number | null }): string | null =>
  isLeasePaper(paper) && mayHaveLead(home) ? LEAD_BOOKLET : null;
