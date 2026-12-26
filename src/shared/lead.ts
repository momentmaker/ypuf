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

/** The owner's own PDF counts as a lease when they called it one. */
export const isLeasePaper = ({ paper, title }: Named): boolean =>
  paper === 'lease' ||
  (paper === 'own' &&
    /\b(lease|rental agreement)\b/i.test(title) &&
    !/addendum|amendment|renewal|extension|guarant/i.test(title));

/** The edition that tenants need in hand before they sign this. Null when they don't need it. 40 CFR 745.107 */
export const bookletFor = (paper: Named, home: { yearBuilt: number | null }): string | null =>
  isLeasePaper(paper) && mayHaveLead(home) ? LEAD_BOOKLET : null;
