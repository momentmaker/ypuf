const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Works on the text, because money never goes through a floating-point number. */
export function dollars(amount: string): string {
  const [whole = '0', cents = '00'] = amount.replace('-', '').split('.');
  return `${amount.startsWith('-') ? '−' : ''}$${whole.replace(/\B(?=(\d{3})+$)/g, ',')}.${cents}`;
}

function parts(date: string): { year: string; month: string; day: number } {
  const [year = '', month = '1', day = '1'] = date.slice(0, 10).split('-');
  return { year, month: MONTHS[Number(month) - 1] ?? '', day: Number(day) };
}

/** The person's own date, not the date in UTC. */
export function localDate(at: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

export function dayName(date: string, today: string): string {
  const { year, month, day } = parts(date);
  return `${month.slice(0, 3)} ${day}${year === today.slice(0, 4) ? '' : `, ${year}`}`;
}

/** Leaves out the year unless the date is more than about a year away. */
function longDay(date: string, today: string): string {
  const { year, month, day } = parts(date);
  const isFar = Math.abs(daysBetween(today, date)) > 330;
  return `${month} ${day}${isFar ? `, ${year}` : ''}`;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / MS_PER_DAY);
}

export function deadline(due: string, today: string): string {
  const days = daysBetween(today, due);
  if (days < 0) return `${-days} ${days === -1 ? 'day' : 'days'} late`;
  if (days === 0) return 'due today';
  if (days === 1) return 'by tomorrow';
  return `by ${longDay(due, today)}`;
}

export function isLate(due: string | null, today: string): boolean {
  return due !== null && due < today;
}

export function fileSize(bytes: number): string {
  const units: [number, string][] = [
    [1024 ** 3, 'GB'],
    [1024 ** 2, 'MB'],
    [1024, 'KB'],
  ];
  const [size, unit] = units.find(([minimum]) => bytes >= minimum) ?? [1024, 'KB'];
  return `${Math.max(1, Math.round((bytes / size) * 10) / 10)} ${unit}`;
}

export function listOf(items: string[]): string {
  if (items.length < 3) return items.join(' and ');
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}
