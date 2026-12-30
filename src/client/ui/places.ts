import { t } from '../../shared/translate.ts';
import type { IconName } from './icon-paths.ts';
import type { ThingName } from './thing-names.ts';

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

/** Every page with a drawing. Its name and its drawing are the same wherever something leads to it. */
export const DRAWN_PAGES = {
  '/repairs': { label: t`Repairs`, thing: 'toolbox' },
  '/listings': { label: t`For rent`, thing: 'sign' },
  '/papers': { label: t`Papers`, thing: 'papers' },
  '/files': { label: t`Photos`, thing: 'photo' },
  '/rent': { label: t`Rent`, thing: 'door' },
  '/rent/bank': { label: t`Bank`, thing: 'bank' },
  '/bills': { label: t`Bills`, thing: 'envelope' },
  '/mailbox': { label: t`Mailbox`, thing: 'mailbox' },
  '/expenses': { label: t`Expenses`, thing: 'receipt' },
  '/spending': { label: t`Spent on each`, thing: 'bars' },
  '/taxes': { label: t`Property tax`, thing: 'courthouse' },
  '/earnings': { label: t`Kept`, thing: 'jar' },
  '/tax-time': { label: t`Tax time`, thing: 'calculator' },
  '/freeze': { label: t`Hard freeze`, thing: 'snowflake' },
  '/ahead': { label: t`What’s ahead`, thing: 'signpost' },
  '/report': { label: t`Your week`, thing: 'week' },
  '/year': { label: t`Your year`, thing: 'street' },
  '/by-itself': { label: t`By itself`, thing: 'lightSwitch' },
  '/ai-changes': { label: t`Your AI`, thing: 'checklist' },
  '/settings': { label: t`Settings`, thing: 'keys' },
} as const satisfies Record<string, { label: string; thing: ThingName }>;

export type DrawnPage = keyof typeof DRAWN_PAGES;

const withoutYear = (pathname: string): string => pathname.replace(/\/\d{4}$/, '');

/** The page whose drawing led here, so that the same one can stand on its horizon. */
export function drawnPageAt(pathname: string): DrawnPage | null {
  const here = withoutYear(pathname);
  return (Object.keys(DRAWN_PAGES) as DrawnPage[]).find((page) => page === here) ?? null;
}

/** What belongs to no place in the menu. Only the map leads there. */
const OTHER_PAGES: DrawnPage[] = ['/ahead', '/report', '/year', '/by-itself', '/ai-changes', '/settings'];

/** Everything there is, so nobody has to remember which menu something is in. */
export const MAP: { title: string; pages: DrawnPage[] }[] = [
  { title: t`Rentals`, pages: ['/repairs', '/listings', '/papers', '/files'] },
  {
    title: t`Money`,
    pages: [
      '/rent',
      '/rent/bank',
      '/mailbox',
      '/bills',
      '/expenses',
      '/taxes',
      '/spending',
      '/earnings',
      '/tax-time',
    ],
  },
  { title: t`You`, pages: OTHER_PAGES },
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
  const page = withoutYear(pathname);
  if (page === '/more' || OTHER_PAGES.some((other) => other === page)) return HOME;
  const parent = MENU.find(({ leadsTo }) => leadsTo.includes(page));
  if (!parent) return null;
  const inCluster = clusterId ? `?${new URLSearchParams({ cluster: clusterId })}` : '';
  return { to: `${parent.to}${inCluster}`, label: parent.label };
}
