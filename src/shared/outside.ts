/** What someone walking past a rental would see today. */
export type Outside =
  | { kind: 'visit'; who: string | null; arrival: string | null }
  /** An ad for it is up. */
  | { kind: 'sign' }
  | { kind: 'moving'; isIn: boolean }
  /** Trash day is today, or tomorrow. */
  | { kind: 'bins'; isToday: boolean };

export function outsideWords(outside: Outside): string {
  switch (outside.kind) {
    case 'visit':
      return [`${outside.who ?? 'A repair visit'} today`, outside.arrival].filter(Boolean).join(', ');
    case 'sign':
      return 'For rent';
    case 'moving':
      return outside.isIn ? 'Moving in today' : 'Moving out today';
    case 'bins':
      return outside.isToday ? 'Trash day' : 'Trash goes out tonight';
  }
}
