import { longDate } from '../../shared/dates.ts';
import { dayOf } from '../../shared/format.ts';
import type { SignedAs } from '../../shared/papers/pdf.ts';
import { HOME_TIME_ZONE } from '../../shared/report.ts';
import type { SignedLine } from '../../shared/signing.ts';
import { writeIn } from '../../shared/translate.ts';

interface Signed {
  name: string;
  typedName: string | null;
  signedAt: string | null;
}

/** For the sheet on the screen. Nobody draws on an application. */
export const signedLine = ({ name, typedName, signedAt }: Signed): SignedLine => ({
  name,
  role: 'Applicant',
  signedAt,
  typedName,
  strokes: null,
});

/** For the PDF, in English like the paper. */
export const signedPdf = ({ name, typedName, signedAt }: Signed): SignedAs => ({
  name,
  role: 'Applicant',
  typedName: typedName ?? name,
  strokes: null,
  signedOn: signedAt === null ? '' : writeIn(null, () => longDate(dayOf(signedAt, HOME_TIME_ZONE))),
});
