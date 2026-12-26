import { Link } from 'react-router';
import { type Application, applicantNames, timesTheRent } from '../../shared/applying.ts';
import { deadline, wholeAmount } from '../../shared/format.ts';
import type { ListingDetail } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { useRead } from '../data.ts';
import { Problem } from './Field.tsx';
import { LitWindow } from './Icon.tsx';
import { Section } from './Section.tsx';

/** Such as "$5,400 a month, 3.5 times the rent". */
export function incomeWords({ income, terms }: Pick<Application, 'income' | 'terms'>): string | null {
  if (income === null) return null;
  const times = timesTheRent(income, terms.rent);
  return times === null
    ? t`${wholeAmount(income)} a month`
    : t`${wholeAmount(income)} a month, ${times} times the rent`;
}

export function standingWords(application: Application, today: string): string {
  const { status, turn, answerBy, applicants, isPast } = application;
  if (status === 'yes') return t`You said yes`;
  if (status === 'no') return t`You said no`;
  if (status === 'taken_back') return t`They took it back`;
  if (isPast) return t`From the last time, and never answered`;
  if (turn === null || answerBy === null) {
    const missing = applicants.filter(({ signedAt }) => signedAt === null);
    return t`Waiting for ${applicantNames(missing)}`;
  }
  const place = turn === 1 ? t`First in line` : t`Number ${turn} in line`;
  return t`${place}, answer ${deadline(answerBy, today)}`;
}

/** Who applied with this ad, first in line first. Nothing when nobody has. */
export function Applications({ listing, today }: { listing: ListingDetail; today: string }) {
  const { clusterId, id: listingId } = listing;
  const { data: applications, error } = useRead('list_applications', { clusterId, listingId });
  if (!error && !applications?.length) return null;
  return (
    <Section title={t`Applications`} id="applications">
      <Problem error={error} />
      <ul className="rows listing-rows">
        {applications?.map((application) => {
          const { id, applicants, turn } = application;
          return (
            <li key={id} className="row">
              {turn !== null && <LitWindow />}
              <span className="grow">
                <Link to={`/applications/${id}`} className="name">
                  {applicantNames(applicants)}
                </Link>
                <span className="soft">{standingWords(application, today)}</span>
              </span>
              <span className="soft">{incomeWords(application)}</span>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
