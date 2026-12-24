import { Link } from 'react-router';
import { Icon } from './Icon.tsx';

/** Moves the page a year at a time. The year is in the address, so it can be kept or shared. */
export function YearSteps({ year }: { year: number }) {
  const isThisYear = year >= new Date().getFullYear();
  return (
    <nav className="year-steps" aria-label="Year">
      <Link to={`?year=${year - 1}`} replace aria-label={String(year - 1)}>
        <Icon name="back" size={20} />
      </Link>
      <span aria-current="true">{year}</span>
      {isThisYear ? (
        <span className="end" />
      ) : (
        <Link to={`?year=${year + 1}`} replace aria-label={String(year + 1)} className="next">
          <Icon name="back" size={20} />
        </Link>
      )}
    </nav>
  );
}
