import { outbox } from './device-outbox.ts';
import { aFewAtATime } from './many.ts';
import type { Owner } from './outbox.ts';
import { noteReceiptTaken } from './phone.ts';
import { lighter } from './photos.ts';

/** Never fails, because a photo that can't be made lighter stays as it is. */
export const lightened = async (picked: File[]): Promise<File[]> =>
  (await aFewAtATime(picked, lighter)).flatMap((one, i) =>
    one.status === 'fulfilled' ? [one.value] : (picked[i] ?? []),
  );

/**
 * Keeps each receipt on this device first, so that no signal or a closed app can't lose it. Once it's kept, taking it
 * again would add it twice, so this doesn't fail when sending does. The mailbox says what still waits.
 */
export async function keepAndSend(owner: Owner, picked: File[], expenseId?: string): Promise<void> {
  await outbox.keep(owner, await lightened(picked), expenseId === undefined ? {} : { expenseId });
  noteReceiptTaken();
  await outbox.sendAll(owner.userId).catch(console.error);
}
