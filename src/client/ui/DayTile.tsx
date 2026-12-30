import { isFarOff } from '../../shared/format.ts';
import { isEnglish, pageLocale } from '../../shared/translate.ts';
import './day-tile.css';

/** One day, like a page of a calendar. It has its year when somebody could take it for the same day this year. */
export function DayTile({ day, today }: { day: string; today: string }) {
  const date = new Date(`${day}T00:00:00Z`);
  const month = date.toLocaleDateString(isEnglish() ? 'en-US' : pageLocale(), {
    month: 'short',
    timeZone: 'UTC',
  });
  return (
    <time dateTime={day} className="day-tile">
      <i>{month}</i>
      {date.getUTCDate()}
      {isFarOff(day, today) && <small>{date.getUTCFullYear()}</small>}
    </time>
  );
}
