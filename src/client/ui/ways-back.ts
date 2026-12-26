import type { WayBack } from './places.ts';

/** What a link can say in its state. */
interface Said {
  /** Where the page it leads to goes back to, instead of where it usually does. */
  back?: WayBack;
  /** The link is itself a way back. */
  isReturn?: boolean;
}

const saidIn = (state: unknown): Said => (state ?? {}) as Said;

const openedFrom = new Map<string, WayBack>();
let lastPath = '';

/** Somebody stayed on a page, went to one under it, or used a way back to it. */
const isStillOn = (pathname: string, { isReturn }: Said): boolean =>
  isReturn === true || lastPath === pathname || lastPath.startsWith(`${pathname}/`);

/** Where somebody opened this page from, when the link said so. Also after a look at the pages under it. */
export function wayBackFrom(pathname: string, state: unknown): WayBack | undefined {
  const said = saidIn(state);
  return said.back ?? (isStillOn(pathname, said) ? openedFrom.get(pathname) : undefined);
}

export function arriveAt(pathname: string, state: unknown): void {
  const said = saidIn(state);
  if (said.back) openedFrom.set(pathname, said.back);
  else if (!isStillOn(pathname, said)) openedFrom.delete(pathname);
  lastPath = pathname;
}
