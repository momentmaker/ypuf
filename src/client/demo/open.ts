import { ApiError, demo, op } from '../api.ts';
import { forgetEverything } from '../data.ts';

/** Gives this browser a fresh account full of made-up rentals. */
export async function startDemo(): Promise<void> {
  await demo.open(null);
  forgetEverything();
}

/** Someone who comes back finds the demo the way they left it. */
export async function openDemo(): Promise<void> {
  try {
    await op('get_account');
  } catch (error) {
    if (!(error instanceof ApiError && error.code === 'unauthenticated')) throw error;
    await startDemo();
  }
}
