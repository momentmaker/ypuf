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
  { to: '/', label: 'Home', icon: 'home', about: 'Your street, and what needs you', shownIn: 'tabs' },
  {
    to: '/properties',
    label: 'Properties',
    icon: 'properties',
    about: 'Your rentals and who owns them',
    shownIn: 'tabs',
  },
  {
    to: '/expenses',
    label: 'Expenses',
    icon: 'expenses',
    about: 'What you spent, laid out like Schedule E',
    shownIn: 'tabs',
  },
  { to: '/files', label: 'Files', icon: 'files', about: 'Receipts, photos, and papers', shownIn: 'tabs' },
  {
    to: '/tax-time',
    label: 'Tax time',
    icon: 'worksheet',
    about: 'Your year laid out like Schedule E, for you or your tax preparer',
    shownIn: 'more',
  },
  {
    to: '/settings',
    label: 'Settings',
    icon: 'settings',
    about: 'Your AI, people, backups, and your data',
    shownIn: 'more',
  },
];

export const MORE: Place = {
  to: '/more',
  label: 'More',
  icon: 'more',
  about: 'Everything else',
  shownIn: 'tabs',
};
