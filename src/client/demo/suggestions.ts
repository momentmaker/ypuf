import type { DemoAskId } from '../../shared/demo.ts';

/** Best first, for a visitor who hasn't asked anything yet. */
const IN_ORDER: DemoAskId[] = [
  'week',
  'sink',
  'county',
  'bank',
  'rules',
  'monday',
  'year',
  'receipt',
  'deposit',
  'proof',
  'applied',
  'move_in',
  'quote',
  'renewal',
  'listing',
  'taxes',
  'freeze',
];

const ABOUT: Record<string, DemoAskId[]> = {
  report: ['monday', 'year', 'week'],
  year: ['year', 'monday'],
  rules: ['rules', 'sink'],
  freeze: ['freeze', 'rules'],
  rent: ['bank', 'renewal', 'move_in', 'deposit'],
  leases: ['proof', 'renewal', 'move_in', 'deposit'],
  repairs: ['sink', 'quote'],
  expenses: ['receipt', 'taxes', 'bank'],
  files: ['receipt'],
  taxes: ['county'],
  'tax-time': ['taxes', 'receipt'],
  listings: ['applied', 'listing'],
  applications: ['applied', 'move_in'],
};

/** What to ask next. What fits the page the visitor is on comes first. */
export function suggestionsFor(pathname: string, asked: DemoAskId[]): DemoAskId[] {
  const [, place = ''] = pathname.split('/');
  return [...new Set([...(ABOUT[place] ?? []), ...IN_ORDER])].filter((ask) => !asked.includes(ask));
}

export const isAsk = (ask: string | null): ask is DemoAskId => IN_ORDER.some((known) => known === ask);
