/** Lets ypuf open without a signal from now on. Leaves a browser that can't do it as it is. */
export async function openWithoutSignal(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register('/sw.js');
}
