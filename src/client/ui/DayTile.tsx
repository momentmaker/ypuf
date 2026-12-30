import { isFarOff, shortMonth } from '../../shared/format.ts';
import './day-tile.css';

/** One day, like a page of a calendar. It has its year when somebody could take it for the same day this year. */
export function DayTile({ day, today }: { day: string; today: string }) {
  const date = new Date(`${day}T00:00:00Z`);
  return (
    <time dateTime={day} className="day-tile">
      <i>{shortMonth(day)}</i>
      {date.getUTCDate()}
      {isFarOff(day, today) && <small>{date.getUTCFullYear()}</small>}
    </time>
  );
}
