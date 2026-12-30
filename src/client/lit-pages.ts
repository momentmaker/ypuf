import type { Home, HomeProperty } from '../shared/home.ts';
import { mailForNow } from '../shared/questions.ts';
import { isMailEmpty } from './street/words.ts';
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

/** The pages where something needs the owner now, by the same rule as the windows and the mailbox on the street. */
export function litPages(
  homes: Pick<HomeProperty, 'needs'>[] | undefined,
  mailbox?: Home['mailbox'],
): Set<DrawnPage> {
  const asking = homes?.flatMap(({ needs }) => needs.filter(({ waitsUntil }) => waitsUntil === null)) ?? [];
  const pages = new Set(asking.flatMap(({ kind }) => PAGE_OF[kind] ?? []));
  if (!mailbox) return pages;
  const mail = mailForNow(mailbox);
  if (mail.bills.length > 0) pages.add('/bills');
  if (!isMailEmpty(mail) && mailbox.waitsUntil === null) pages.add('/mailbox');
  return pages;
}
