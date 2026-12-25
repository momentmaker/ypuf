import { type LeaseRead, MOST_LEASE_PAGES } from '../shared/lease-reading.ts';
import type { AccountContext } from './context.ts';
import { AppError } from './errors.ts';
import { detectType } from './files.ts';
import { giveBack, takeOneForLease } from './operations/receipt-reading.ts';

/** The pages in a form that a browser sent, each a JPEG. */
export async function leasePagesIn(form: FormData): Promise<ArrayBuffer[]> {
  const sent = form.getAll('page').filter((page) => page instanceof File);
  if (sent.length === 0 || sent.length > MOST_LEASE_PAGES) {
    throw new AppError('invalid_input', `Send 1 to ${MOST_LEASE_PAGES} pages.`);
  }
  const pages = await Promise.all(sent.map((page) => page.arrayBuffer()));
  if (pages.some((page) => detectType(new Uint8Array(page)) !== 'image/jpeg')) {
    throw new AppError('invalid_input', 'Send each page as a JPEG.');
  }
  return pages;
}

/**
 * Has Claude read a signed lease. Nothing of it is stored here, neither the pages nor the answer: the owner hasn't
 * decided yet whether to keep it, or with which rental.
 */
export async function readLeaseFor(ctx: AccountContext, pages: ArrayBuffer[]): Promise<LeaseRead> {
  if (!ctx.readLease) throw new AppError('unavailable', 'This ypuf isn’t set up to read leases.');
  await takeOneForLease(ctx);
  try {
    const found = await ctx.readLease({ pages, today: ctx.now.toISOString().slice(0, 10) });
    if (found.problem === 'too_long') await giveBack(ctx);
    return found;
  } catch (error) {
    console.error('A lease could not be read', error);
    await giveBack(ctx);
    throw new AppError('unavailable', 'ypuf can’t read this right now. You can type it in.');
  }
}
