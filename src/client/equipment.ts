import { daysAfter, longDate } from '../shared/dates.ts';
import {
  ageOf,
  EQUIPMENT_KINDS,
  type Equipment,
  isUnderWarranty,
  mustBeReplaced,
  WARRANTY_NOTICE_DAYS,
  wearOf,
} from '../shared/equipment.ts';
import { plural, t } from '../shared/translate.ts';

/** Such as "Everwarm, model EW-40, serial number A1409". */
export const labelWords = ({ brand, model, serial }: Pick<Equipment, 'brand' | 'model' | 'serial'>): string =>
  [brand, model && t`model ${model}`, serial && t`serial number ${serial}`].filter(Boolean).join(t`, `);

function usualAge([from, to]: readonly [number, number]): string {
  return from === to ? t`about ${from} years` : t`${from} to ${to} years`;
}

/** How old it is, and what to do about that. Null when nobody knows. */
export function ageWords(one: Equipment, today: string): string | null {
  const age = ageOf(one, today);
  if (age === null) return null;
  const since = one.madeOn
    ? t`Made in ${one.madeOn.slice(0, 4)}`
    : t`Installed in ${(one.installedOn ?? '').slice(0, 4)}`;
  const old = age === 0 ? t`${since}.` : t`${since}, ${plural(age, 'year')} old.`;
  const { lasts } = EQUIPMENT_KINDS[one.kind];
  const wear = wearOf(one, today);
  if (lasts === null || wear === null || wear === 'fine') return old;
  if (one.kind === 'smoke_alarm') return t`${old} Smoke alarms are only good for 10 years. Get a new one.`;
  return wear === 'old'
    ? t`${old} These usually last ${usualAge(lasts)}, so set some money aside for a new one.`
    : t`${old} These usually last ${usualAge(lasts)}.`;
}

export function warrantyWords(one: Pick<Equipment, 'warrantyUntil'>, today: string): string | null {
  const { warrantyUntil } = one;
  if (warrantyUntil === null) return null;
  return isUnderWarranty(one, today)
    ? t`Under warranty until ${longDate(warrantyUntil)}.`
    : t`The warranty ended ${longDate(warrantyUntil)}.`;
}

/** The last month of a warranty is the time to have small things fixed. */
export const isWarrantyEnding = (one: Equipment, today: string): boolean =>
  !one.isWarrantySeen &&
  isUnderWarranty(one, today) &&
  (one.warrantyUntil ?? '') <= daysAfter(today, WARRANTY_NOTICE_DAYS);

export const needsLook = (one: Equipment, today: string): boolean =>
  mustBeReplaced(one, today) || isWarrantyEnding(one, today);
