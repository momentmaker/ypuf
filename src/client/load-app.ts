const TRIES_KEY = 'ypuf.tries';
const MOST_TRIES = 4;
const MS_BETWEEN_TRIES = 1500;

/**
 * For a few seconds after an update, some of Cloudflare's servers still have the version before it, without the files
 * that the new page wants. Loading the page again gets one that fits.
 */
export async function loadOrTryAgain<App>(load: () => Promise<App>): Promise<App> {
  try {
    const app = await load();
    sessionStorage.removeItem(TRIES_KEY);
    return app;
  } catch (error) {
    const tries = Number(sessionStorage.getItem(TRIES_KEY)) + 1;
    if (tries >= MOST_TRIES) {
      sessionStorage.removeItem(TRIES_KEY);
      throw error;
    }
    sessionStorage.setItem(TRIES_KEY, String(tries));
    await new Promise((resolve) => setTimeout(resolve, MS_BETWEEN_TRIES));
    window.location.reload();
    return new Promise(() => {});
  }
}
