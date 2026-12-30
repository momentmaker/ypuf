import { isEnglish, pageLocale } from '../../shared/translate.ts';
import './day-tile.css';

/** One day, like a page of a calendar. The words beside it have to say the day, too, when it matters that it's near. */
export function DayTile({ day }: { day: string }) {
  const date = new Date(`${day}T00:00:00Z`);
  const month = date.toLocaleDateString(isEnglish() ? 'en-US' : pageLocale(), {
    month: 'short',
    timeZone: 'UTC',
  });
  return (
    <time dateTime={day} className="day-tile">
      <i>{month}</i>
      {date.getUTCDate()}
    </time>
  );
}
