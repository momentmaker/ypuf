import type { Lease } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { newLeasePath } from '../links.ts';
import { isRunning } from '../rent.ts';
import { DRAWN_PAGES } from '../ui/places.ts';
import type { ThingName } from '../ui/thing-names.ts';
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
  const words = typed.replace(SMALL_WORDS, ' ').replace(/[?!,;]+(?=\s|$)/g, ' ');
  return words.replace(/\s+/g, ' ').trim() || typed.trim();
}

interface PageToOpen {
  to: string;
  label: string;
  thing: ThingName;
  /** Other words for it, in small letters. */
  words: string;
  /** Only for somebody who can add to the rentals. */
  isToAdd?: boolean;
}

const PAGES: PageToOpen[] = [
  {
    to: '/leases/new',
    label: t`New lease`,
    thing: 'door',
    words: 'add tenant tenants 租约 租客',
    isToAdd: true,
  },
  {
    to: '/properties/new',
    label: t`Add a property`,
    thing: 'house',
    words: 'new rental house 房子',
    isToAdd: true,
  },
  { to: '/properties', label: t`Rentals`, thing: 'house', words: 'properties houses 房子' },
  { ...DRAWN_PAGES['/repairs'], to: '/repairs', words: 'vendors plumber people you call 维修' },
  {
    ...DRAWN_PAGES['/listings'],
    to: '/listings',
    words: 'listings ads vacancy yard sign applications applicants 出租 申请',
  },
  {
    ...DRAWN_PAGES['/papers'],
    to: '/papers',
    words: 'documents forms templates notices sign signing 文件 签字',
  },
  { ...DRAWN_PAGES['/files'], to: '/files', words: 'and files 照片和文件 pictures deleted trash 照片' },
  { to: '/money', label: t`Money`, thing: 'jar', words: '钱' },
  { ...DRAWN_PAGES['/rent'], to: '/rent', words: 'late payments tenants 房租 租客' },
  { ...DRAWN_PAGES['/bills'], to: '/bills', words: 'due 账单' },
  { ...DRAWN_PAGES['/expenses'], to: '/expenses', words: 'costs receipts spending 支出' },
  {
    ...DRAWN_PAGES['/earnings'],
    to: '/earnings',
    words: 'what each one makes 每套赚多少 earnings profit income 赚',
  },
  { ...DRAWN_PAGES['/spending'], to: '/spending', words: 'spending' },
  { ...DRAWN_PAGES['/taxes'], to: '/taxes', words: 'taxes protest appraisal county 地税' },
  {
    ...DRAWN_PAGES['/tax-time'],
    to: '/tax-time',
    words: 'schedule e accountant cpa irs taxes 报税 会计',
  },
  { ...DRAWN_PAGES['/rent/bank'], to: '/rent/bank', words: 'from your statement csv import 银行流水' },
  { ...DRAWN_PAGES['/mailbox'], to: '/mailbox', words: 'receipts 信箱 收据' },
  {
    ...DRAWN_PAGES['/ahead'],
    to: '/ahead',
    words: 'calendar upcoming coming up next deadlines due dates road schedule 日历 接下来 截止',
  },
  { ...DRAWN_PAGES['/report'], to: '/report', words: 'report weekly 周报' },
  { ...DRAWN_PAGES['/year'], to: '/year', words: 'review 年' },
  {
    ...DRAWN_PAGES['/by-itself'],
    to: '/by-itself',
    words: 'what ypuf does automatic rules switches messages itself 自动',
  },
  { ...DRAWN_PAGES['/ai-changes'], to: '/ai-changes', words: 'what your did undo changes agent' },
  {
    ...DRAWN_PAGES['/settings'],
    to: '/settings',
    words: 'language people invite share export account sign out ai connect claude chatgpt 设置 语言 导出',
  },
  { to: '/backup', label: t`Weekly backup`, thing: 'keys', words: 'backups restore bucket 备份' },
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
