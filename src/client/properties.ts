import type { Building } from '../shared/buildings.ts';
import { localDate } from '../shared/format.ts';
import type { HomeProperty } from '../shared/home.ts';
import type { House } from '../shared/house.ts';
import { useRead } from './data.ts';
import { guessHouse } from './street/paint.ts';

type Named = Pick<HomeProperty, 'street' | 'nickname'>;

export const nameOf = ({ nickname, street }: Named): string => nickname ?? street;

type Drawn = Pick<HomeProperty, 'house' | 'kind' | 'id'> & { building?: Building | null | undefined };

export function houseOf({ house, building, kind, id }: Drawn): House {
  return house ?? guessHouse(building ?? kind, id);
}

/** The same request as the home screen makes, so coming from there it is already loaded. */
export function useHomes() {
  const { data, error, reload } = useRead('get_home', { today: localDate(new Date()) });
  return { homes: data?.homes, mailbox: data?.mailbox, error, reload };
}

/** With one rental, nobody has to pick it. Empty when there are more, or none. */
export const onlyId = (properties: { id: string }[]): string =>
  properties.length === 1 ? (properties[0]?.id ?? '') : '';

export function usePropertyNames(clusterId: string): { id: string; name: string }[] | undefined {
  const { homes } = useHomes();
  return homes
    ?.filter((home) => home.clusterId === clusterId)
    .map((home) => ({ id: home.id, name: nameOf(home) }))
    .toSorted((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
}
