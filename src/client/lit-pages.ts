import type { HomeProperty } from '../shared/home.ts';
import type { DrawnPage } from './ui/places.ts';

type Kind = HomeProperty['needs'][number]['kind'];

/** Where each kind of need is taken care of. Null for what has a page of its own. */
const PAGE_OF: Record<Kind, DrawnPage | null> = {
  rent: '/rent',
  deadline: '/rent',
  bill: '/bills',
  receipt: '/expenses',
  repair: '/repairs',
  equipment: '/repairs',
  signing: '/papers',
  application: '/listings',
  protest: '/taxes',
  hearing: '/taxes',
  message: null,
  request: null,
  offer: null,
};

/** The pages where something needs the owner now, by the same rule as the windows on the street. */
export function litPages(homes: Pick<HomeProperty, 'needs'>[] | undefined): Set<DrawnPage> {
  const asking = homes?.flatMap(({ needs }) => needs.filter(({ waitsUntil }) => waitsUntil === null)) ?? [];
  return new Set(asking.flatMap(({ kind }) => PAGE_OF[kind] ?? []));
}
