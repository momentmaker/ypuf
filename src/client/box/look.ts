import type { Lease } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { newLeasePath } from '../links.ts';
import { isRunning } from '../rent.ts';
import type { IconName } from '../ui/icon-paths.ts';
import { type Place, placesIn, tenantsIn } from './named.ts';

interface Known {
  today: string;
  places: Place[];
  leases: Lease[];
}

/** Who and where the words name, without asking the server. */
export function knownIn(
  typed: string,
  { today, places, leases }: Known,
): { leases: Lease[]; places: Place[] } {
  const where = placesIn(typed, places);
  const who = tenantsIn(where.rest, leases);
  const livesThere = (lease: Lease) =>
    isRunning(lease, today) &&
    where.value.some(
      ({ place, unitId }) =>
        lease.propertyId === place.propertyId &&
        (unitId === null || lease.unitId === null || lease.unitId === unitId),
    );
  return {
    leases: who.value.length > 0 ? who.value : leases.filter(livesThere),
    places: [...new Set(where.value.map(({ place }) => place))],
  };
}

const SMALL_WORDS =
  /\b(?:how much|how many|did|do|does|have|has|i|we|my|our|spend|spent|on|at|for|to|the|a|an|is|are|was|were|what|when|where|who|which|show|me|find|look|search|all|of|in|and|from|about|it)\b/gi;

/** The search wants every word to be there, so the small ones of a question are in its way. */
export function searchWords(typed: string): string {
  const words = (/\d/.test(typed) ? typed : typed.replace(SMALL_WORDS, ' ')).replace(/[?!,;]+(?=\s|$)/g, ' ');
  return words.replace(/\s+/g, ' ').trim() || typed.trim();
}

interface PageToOpen {
  to: string;
  label: string;
  icon: IconName;
  /** Other words for it, in small letters. */
  words: string;
  /** Only for somebody who can add to the rentals. */
  isToAdd?: boolean;
}

const PAGES: PageToOpen[] = [
  {
    to: '/leases/new',
    label: t`New lease`,
    icon: 'rent',
    words: 'add tenant tenants 租约 租客',
    isToAdd: true,
  },
  {
    to: '/properties/new',
    label: t`Add a property`,
    icon: 'properties',
    words: 'new rental house 房子',
    isToAdd: true,
  },
  { to: '/properties', label: t`Rentals`, icon: 'properties', words: 'properties houses 房子' },
  { to: '/repairs', label: t`Repairs`, icon: 'repairs', words: 'vendors plumber people you call 维修' },
  {
    to: '/listings',
    label: t`For rent`,
    icon: 'listings',
    words: 'listings ads vacancy yard sign applications applicants 出租 申请',
  },
  {
    to: '/papers',
    label: t`Papers`,
    icon: 'papers',
    words: 'documents forms templates notices sign signing 文件 签字',
  },
  { to: '/files', label: t`Photos and files`, icon: 'files', words: 'pictures deleted trash 照片' },
  { to: '/money', label: t`Money`, icon: 'expenses', words: '钱' },
  { to: '/rent', label: t`Rent`, icon: 'rent', words: 'late payments tenants 房租 租客' },
  { to: '/bills', label: t`Bills`, icon: 'bills', words: 'due 账单' },
  { to: '/expenses', label: t`Expenses`, icon: 'expenses', words: 'costs receipts spending 支出' },
  { to: '/earnings', label: t`What each one makes`, icon: 'earnings', words: 'earnings profit income 赚' },
  { to: '/spending', label: t`Spent on each`, icon: 'expenses', words: 'spending' },
  { to: '/taxes', label: t`Property tax`, icon: 'taxes', words: 'taxes protest appraisal county 地税' },
  {
    to: '/tax-time',
    label: t`Tax time`,
    icon: 'taxes',
    words: 'schedule e accountant cpa irs taxes 报税 会计',
  },
  { to: '/rent/bank', label: t`From your bank`, icon: 'bills', words: 'statement csv import 银行' },
  { to: '/mailbox', label: t`Mailbox`, icon: 'receipt', words: 'receipts 信箱 收据' },
  { to: '/report', label: t`Your week`, icon: 'week', words: 'report weekly 周报' },
  { to: '/year', label: t`Your year`, icon: 'year', words: 'review 年' },
  {
    to: '/by-itself',
    label: t`What ypuf does`,
    icon: 'rules',
    words: 'automatic rules switches messages itself 自动',
  },
  { to: '/ai-changes', label: t`What your AI did`, icon: 'undo', words: 'undo changes agent' },
  {
    to: '/settings',
    label: t`Settings`,
    icon: 'settings',
    words: 'language people invite share export account sign out ai connect claude chatgpt 设置 语言 导出',
  },
  { to: '/backup', label: t`Weekly backup`, icon: 'settings', words: 'backups restore bucket 备份' },
];

const wordsIn = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const HAN = /\p{Script=Han}/u;
const FEWEST_LETTERS = 2;
const MOST_PAGES = 3;

/** Pages whose name the words are, or start to be. */
export function pagesFor(typed: string, { places, canWrite }: Known & { canWrite: boolean }): PageToOpen[] {
  const where = placesIn(typed, places);
  const said = wordsIn(where.rest.replace(/\bfor\b/gi, ' '));
  if (said.join('').length < FEWEST_LETTERS && !HAN.test(typed)) return [];
  const fits = (words: string[]) =>
    said.length > 0 &&
    said.every((word) => words.some((one) => one.startsWith(word) || (HAN.test(word) && one.includes(word))));
  const [spot] = where.value;
  return PAGES.filter(({ isToAdd }) => canWrite || !isToAdd)
    .map((page) => ({
      page,
      weight: fits(wordsIn(page.label)) ? 2 : fits(wordsIn(`${page.label} ${page.words}`)) ? 1 : 0,
    }))
    .filter(({ weight, page }) => weight > 0 && (spot === undefined || page.to === '/leases/new'))
    .toSorted((a, b) => b.weight - a.weight)
    .slice(0, MOST_PAGES)
    .map(({ page }) =>
      page.to === '/leases/new' && spot
        ? { ...page, to: newLeasePath(spot.place.propertyId, spot.unitId) }
        : page,
    );
}
