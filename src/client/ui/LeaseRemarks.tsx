import { wholeDay } from '../../shared/format.ts';
import type { LeaseRead } from '../../shared/lease-reading.ts';
import { dollars, fromCents, toCents } from '../../shared/money.ts';
import { t } from '../../shared/translate.ts';
import './lease-remarks.css';

interface LeaseRemarksProps {
  read: LeaseRead;
  /** More than one for photos of the pages. */
  fileCount: number;
  /** How many pages at the end nobody looked at. */
  leftOut: number;
  today: string;
  /** The last day in the form right now. */
  endsOn: string;
  /** Whether the address on the lease is one of their rentals. */
  isKnown: boolean;
  /** The rental that the page went to because of the lease, when it was about another one before. */
  switchedTo: string | null;
  onStillThere: () => void;
}

const PROBLEMS: Record<NonNullable<LeaseRead['problem']>, string> = {
  unreadable: t`ypuf couldn’t make this one out, so type it in yourself. The file goes with the lease anyway.`,
  too_long: t`This one is too long for ypuf to read, so type it in yourself. The file goes with the lease anyway.`,
};

/** What the lease says that the form can't show, and what an owner knows better than a piece of paper. */
export function LeaseRemarks(props: LeaseRemarksProps) {
  const { read, fileCount, leftOut, today, endsOn, isKnown, switchedTo, onStillThere } = props;
  const { problem, street, deposit, petDeposit } = read;
  if (problem !== null) return <p>{PROBLEMS[problem]}</p>;
  const security = deposit !== null && petDeposit !== null && toCents(deposit) - toCents(petDeposit);
  return (
    <>
      <p>
        <strong>{t`Filled in from your lease. Look it over, then add it.`}</strong>
      </p>
      <ul className="lease-remarks">
        {switchedTo !== null && <li>{t`It’s for ${switchedTo}, so that’s the one picked now.`}</li>}
        {street !== null && !isKnown && (
          <li>{t`The lease is for ${street}, which isn’t one of your rentals here. Check which one you picked.`}</li>
        )}
        {endsOn !== '' && endsOn < today && (
          <li>
            {t`It ended on ${wholeDay(endsOn)}. If they still live there, it goes on from month to month. Check that the rent is what they pay now.`}{' '}
            <button
              type="button"
              className="text-button"
              onClick={onStillThere}
            >{t`They still live there`}</button>
          </li>
        )}
        {security !== false && petDeposit !== null && toCents(petDeposit) > 0 && (
          <li>{t`The deposit is ${dollars(fromCents(security))} and ${dollars(petDeposit)} for a pet. You hold both until they leave.`}</li>
        )}
        {fileCount > 1 && <li>{t`The photos were read as pages, in the order of their names.`}</li>}
        {leftOut > 0 && <li>{t`ypuf didn’t look at the last ${leftOut} pages.`}</li>}
      </ul>
    </>
  );
}
