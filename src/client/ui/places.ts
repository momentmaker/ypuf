import { t } from '../../shared/translate.ts';
import type { IconName } from './Icon.tsx';

interface Place {
  to: string;
  label: string;
  icon: IconName;
  /** What it is for, on the page that lists everything. */
  about: string;
  /** In the phone's tabs, in the computer's top bar, or only on the page that lists everything. */
  shownIn: 'tabs' | 'bar' | 'more';
}

/** Every place in ypuf, in the order a landlord's week tends to need them. */
export const PLACES: Place[] = [
  { to: '/', label: t`Home`, icon: 'home', about: t`Your street, and what needs you`, shownIn: 'tabs' },
  {
    to: '/report',
    label: t`Your week`,
    icon: 'week',
    about: t`What came in, what went out, and what your AI did. By email on Mondays, if you like`,
    shownIn: 'more',
  },
  {
    to: '/year',
    label: t`Your year`,
    icon: 'year',
    about: t`Everything you handled, and a picture of your street to show around`,
    shownIn: 'more',
  },
  {
    to: '/properties',
    label: t`Properties`,
    icon: 'properties',
    about: t`Your rentals and who owns them`,
    shownIn: 'bar',
  },
  {
    to: '/rent',
    label: t`Rent`,
    icon: 'rent',
    about: t`Who lives where, who paid, and what’s due`,
    shownIn: 'tabs',
  },
  {
    to: '/expenses',
    label: t`Expenses`,
    icon: 'expenses',
    about: t`What you spent, laid out like Schedule E`,
    shownIn: 'tabs',
  },
  {
    to: '/bills',
    label: t`Bills`,
    icon: 'bills',
    about: t`What goes out and when. Mortgage, insurance, and the rest fill themselves in`,
    shownIn: 'more',
  },
  {
    to: '/earnings',
    label: t`What each one makes`,
    icon: 'earnings',
    about: t`What’s left of the rent at each rental, after every cost and the loan`,
    shownIn: 'more',
  },
  {
    to: '/repairs',
    label: t`Repairs`,
    icon: 'repairs',
    about: t`What’s broken, who fixes it, and what it should cost`,
    shownIn: 'tabs',
  },
  {
    to: '/taxes',
    label: t`Property tax`,
    icon: 'taxes',
    about: t`Is the county charging you too much? Your case, and the letter to send`,
    shownIn: 'bar',
  },
  { to: '/files', label: t`Files`, icon: 'files', about: t`Receipts, photos, and papers`, shownIn: 'more' },
  {
    to: '/papers',
    label: t`Papers`,
    icon: 'papers',
    about: t`A lease, a renewal, a late rent notice, and more, filled in for you. Templates for Texas`,
    shownIn: 'more',
  },
  {
    to: '/listings',
    label: t`Listings`,
    icon: 'listings',
    about: t`Write the ad, check it, and get it posted`,
    shownIn: 'more',
  },
  {
    to: '/tax-time',
    label: t`Tax time`,
    icon: 'worksheet',
    about: t`Your year laid out like Schedule E, for you or your tax preparer`,
    shownIn: 'more',
  },
  {
    to: '/freeze',
    label: t`Hard freezes`,
    icon: 'freeze',
    about: t`Whether one is coming, and a message ready for every tenant`,
    shownIn: 'more',
  },
  {
    to: '/by-itself',
    label: t`What ypuf does`,
    icon: 'rules',
    about: t`What goes on by itself, with a switch for each. And what your AI may do`,
    shownIn: 'more',
  },
  {
    to: '/ai-changes',
    label: t`What your AI did`,
    icon: 'undo',
    about: t`Everything it changed, and a way to take it back`,
    shownIn: 'more',
  },
  {
    to: '/settings',
    label: t`Settings`,
    icon: 'settings',
    about: t`Your AI, people, backups, and your data`,
    shownIn: 'more',
  },
];

export const MORE: Place = {
  to: '/more',
  label: t`More`,
  icon: 'more',
  about: t`Everything else`,
  shownIn: 'tabs',
};
