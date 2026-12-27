import { t } from '../../shared/translate.ts';
import type { IconName } from './icon-paths.ts';

export interface WayBack {
  to: string;
  label: string;
  state?: object | undefined;
}

interface MenuPlace {
  to: string;
  label: string;
  icon: IconName;
  /** Where its page leads. Somebody there is still in this place. */
  leadsTo: string[];
}

export const MENU: MenuPlace[] = [
  { to: '/', label: t`Home`, icon: 'home', leadsTo: [] },
  {
    to: '/properties',
    label: t`Rentals`,
    icon: 'properties',
    leadsTo: ['/repairs', '/listings', '/papers', '/files', '/freeze', '/leases', '/applications'],
  },
  {
    to: '/money',
    label: t`Money`,
    icon: 'expenses',
    leadsTo: ['/rent', '/rent/bank', '/bills', '/expenses', '/earnings', '/spending', '/taxes', '/tax-time'],
  },
];

interface OtherPlace {
  to: string;
  label: string;
  icon: IconName;
  about: string;
}

/** What belongs to no place in the menu. The box leads there. */
export const OTHER_PLACES: OtherPlace[] = [
  {
    to: '/report',
    label: t`Your week`,
    icon: 'week',
    about: t`What came in, what went out, and what your AI did. By email on Mondays, if you like`,
  },
  {
    to: '/year',
    label: t`Your year`,
    icon: 'year',
    about: t`Everything you handled, and a picture of your street to show around`,
  },
  {
    to: '/by-itself',
    label: t`What ypuf does`,
    icon: 'rules',
    about: t`What goes on by itself, with a switch for each. And what your AI may do`,
  },
  {
    to: '/ai-changes',
    label: t`What your AI did`,
    icon: 'undo',
    about: t`Everything it changed, and a way to take it back`,
  },
  {
    to: '/settings',
    label: t`Settings`,
    icon: 'settings',
    about: t`Your AI, people, backups, and your data`,
  },
];

const isAt = (to: string, pathname: string): boolean => pathname === to || pathname.startsWith(`${to}/`);

/** Which place in the menu somebody is in, such as Money on the page of bills. Null when it's none of them. */
export function menuPlaceOf(pathname: string): string | null {
  const place = MENU.find(({ to, leadsTo }) =>
    to === '/' ? pathname === to : [to, ...leadsTo].some((one) => isAt(one, pathname)),
  );
  return place?.to ?? null;
}

const HOME: WayBack = { to: '/', label: t`Home` };

/** The way back from a page that one in the menu leads to, or that belongs to none of them. Null on that page's own subpages, which know theirs. */
export function backFrom(pathname: string, clusterId: string | null): WayBack | null {
  const page = pathname.replace(/\/\d{4}$/, '');
  if (page === '/more' || OTHER_PLACES.some(({ to }) => to === page)) return HOME;
  const parent = MENU.find(({ leadsTo }) => leadsTo.includes(page));
  if (!parent) return null;
  const inCluster = clusterId ? `?${new URLSearchParams({ cluster: clusterId })}` : '';
  return { to: `${parent.to}${inCluster}`, label: parent.label };
}
