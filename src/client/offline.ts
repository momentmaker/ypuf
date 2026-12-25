/** The name in public/sw.js. */
const SHELL = 'ypuf-shell';

/** The scripts that this page loaded before the service worker was there to keep them. */
const scriptsHere = (): string[] =>
  performance
    .getEntriesByType('resource')
    .map(({ name }) => name)
    .filter((name) => new URL(name).pathname.startsWith('/assets/'));

/** Lets ypuf open without a signal from now on. Leaves a browser that can't do it as it is. */
export async function openWithoutSignal(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register('/sw.js');
  const shell = await caches.open(SHELL);
  for (const address of ['/', ...scriptsHere()]) {
    if (!(await shell.match(address, { ignoreVary: true }))) await shell.add(address);
  }
}
