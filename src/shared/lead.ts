/** Paint with lead in it was banned for homes that year. */
const LEAD_YEAR = 1978;

/** The booklet that goes to the tenants before anyone signs. */
export const EPA_BOOKLET = 'https://www.epa.gov/lead/protect-your-family-lead-your-home-english';

/** Also when nobody knows how old it is. */
export const mayHaveLead = ({ yearBuilt }: { yearBuilt: number | null }): boolean =>
  yearBuilt === null || yearBuilt < LEAD_YEAR;
