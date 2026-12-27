import { unitWords } from '../../shared/buildings.ts';
import { toCents } from '../../shared/money.ts';
import { t } from '../../shared/translate.ts';
import { isRunning } from '../rent.ts';
import type { Books } from './heard.ts';

/** Shorter to type than "$745.00", and just as clear. */
const typedAmount = (amount: string): string => amount.replace(/\.00$/, '');

/** What somebody could type, with their own tenants and rentals in it. */
export function examplesFor({ today, places, leases }: Books): string[] {
  const [place] = places;
  if (!place) return [];
  const living = leases.filter((lease) => isRunning(lease, today));
  const renter = living.find(({ isLate }) => isLate) ?? living[0];
  const [first = ''] = renter?.tenants[0]?.name.split(' ') ?? [];
  const withUnits = places.find(({ units }) => units.length > 0);
  const unit = withUnits?.units.find(({ id }) => id === renter?.unitId) ?? withUnits?.units[0];
  return [
    ...(renter
      ? [t`${first} paid ${typedAmount(toCents(renter.balance) > 0 ? renter.balance : renter.rent)}`]
      : []),
    t`84.12 Home Depot, ${place.name}`,
    unit ? t`The sink leaks in ${unitWords(unit.name)}` : t`The sink leaks at ${place.name}`,
  ];
}
