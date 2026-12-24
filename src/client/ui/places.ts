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
    to: '/report',
    label: 'Your week',
    icon: 'week',
    about: 'What came in, what went out, and what your AI did. By email on Mondays, if you like',
    shownIn: 'more',
  },
  {
    to: '/year',
    label: 'Your year',
    icon: 'year',
    about: 'Everything you handled, and a picture of your street to show around',
    shownIn: 'more',
  },
  {
    to: '/properties',
    label: 'Properties',
    icon: 'properties',
    about: 'Your rentals and who owns them',
    shownIn: 'bar',
  },
  {
    to: '/rent',
    label: 'Rent',
    icon: 'rent',
    about: 'Who lives where, who paid, and what’s due',
    shownIn: 'tabs',
  },
  {
    to: '/expenses',
    label: 'Expenses',
    icon: 'expenses',
    about: 'What you spent, laid out like Schedule E',
    shownIn: 'tabs',
  },
  {
    to: '/bills',
    label: 'Bills',
    icon: 'bills',
    about: 'What goes out and when. Mortgage, insurance, and the rest fill themselves in',
    shownIn: 'more',
  },
  {
    to: '/repairs',
    label: 'Repairs',
    icon: 'repairs',
    about: 'What’s broken, who fixes it, and what it should cost',
    shownIn: 'tabs',
  },
  {
    to: '/taxes',
    label: 'Property tax',
    icon: 'taxes',
    about: 'Is the county charging you too much? Your case, and the letter to send',
    shownIn: 'bar',
  },
  { to: '/files', label: 'Files', icon: 'files', about: 'Receipts, photos, and papers', shownIn: 'more' },
  {
    to: '/listings',
    label: 'Listings',
    icon: 'listings',
    about: 'Write the ad, check it, and get it posted',
    shownIn: 'more',
  },
  {
    to: '/tax-time',
    label: 'Tax time',
    icon: 'worksheet',
    about: 'Your year laid out like Schedule E, for you or your tax preparer',
    shownIn: 'more',
  },
  {
    to: '/freeze',
    label: 'Hard freezes',
    icon: 'freeze',
    about: 'Whether one is coming, and a message ready for every tenant',
    shownIn: 'more',
  },
  {
    to: '/rules',
    label: 'House rules',
    icon: 'rules',
    about: 'What your AI may do without asking you',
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
