import { t } from './translate.ts';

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
      return [t`${outside.who ?? t`A repair visit`} today`, outside.arrival].filter(Boolean).join(t`, `);
    case 'sign':
      return t`For rent`;
    case 'moving':
      return outside.isIn ? t`Moving in today` : t`Moving out today`;
    case 'bins':
      return outside.isToday ? t`Trash day today` : t`Trash goes out tonight`;
  }
}
