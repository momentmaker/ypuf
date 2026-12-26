import { Link, useLocation, useSearchParams } from 'react-router';
import { t } from '../../shared/translate.ts';
import { Icon } from './Icon.tsx';

interface YearStepsProps {
  year: number;
  /** Where each year is, when it isn't in the query. */
  path?: (year: number) => string;
}

/** Moves the page a year at a time. The year is in the address, so it can be kept or shared. */
export function YearSteps({ year, path }: YearStepsProps) {
  const [params] = useSearchParams();
  const { state } = useLocation();
  const isThisYear = year >= new Date().getFullYear();
  const linkTo = (to: number) => {
    const next = new URLSearchParams(params);
    if (!path) next.set('year', String(to));
    return { pathname: path?.(to), search: next.toString() };
  };
  return (
    <nav className="year-steps" aria-label={t`Year`}>
      <Link to={linkTo(year - 1)} replace state={state} aria-label={String(year - 1)}>
        <Icon name="back" size={20} />
      </Link>
      <span aria-current="true">{year}</span>
      {isThisYear ? (
        <span className="end" />
      ) : (
        <Link to={linkTo(year + 1)} replace state={state} aria-label={String(year + 1)} className="next">
          <Icon name="back" size={20} />
        </Link>
      )}
    </nav>
  );
}
