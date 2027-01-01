import { useSyncExternalStore } from 'react';
import type { Device, Invitation } from './invitation.ts';

/** Chrome hands this over by itself, and only it can open the question about the icon. */
interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
}

const TOOK_RECEIPT_KEY = 'ypuf.took-receipt';
const SAID_NO_KEY = 'ypuf.said-no';

let installPrompt: InstallPrompt | null = null;
const listeners = new Set<() => void>();

/** Goes up whenever something about this device changed. */
let version = 0;
export function noteChange(): void {
  version += 1;
  for (const listener of listeners) listener();
}

/** Has to run before anything else, because Chrome says it once and early. */
export function listenForInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event as InstallPrompt;
    noteChange();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    noteChange();
  });
}

/** What you press with a finger has a camera. A computer would only show its files. */
export const isPhone = (): boolean => window.matchMedia('(pointer: coarse)').matches;

/** Every browser on an iPhone or iPad has this, and no other one does. */
const standalone = (): boolean | undefined => (navigator as { standalone?: boolean }).standalone;

export const isIphone = (): boolean => standalone() !== undefined;

export const isInstalled = (): boolean =>
  standalone() === true || window.matchMedia('(display-mode: standalone)').matches;

export const canNotify = (): boolean =>
  'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;

const saidNo = (): Invitation[] => (localStorage.getItem(SAID_NO_KEY)?.split(' ') ?? []) as Invitation[];

const howToAdd = (): Device['howToAdd'] => (installPrompt ? 'one tap' : isIphone() ? 'by hand' : null);

const lookAtDevice = (): Device => ({
  isPhone: isPhone(),
  isInstalled: isInstalled(),
  howToAdd: howToAdd(),
  hasTakenReceipt: localStorage.getItem(TOOK_RECEIPT_KEY) !== null,
  mayNotify: canNotify() ? Notification.permission : null,
  saidNo: saidNo(),
});

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDevice(): Device {
  useSyncExternalStore(subscribe, () => version);
  return lookAtDevice();
}

/** A full phone forgets it, and at worst ypuf asks once more. That's no reason for anything else to fail. */
function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.error(error);
  }
  noteChange();
}

export const noteReceiptTaken = (): void => remember(TOOK_RECEIPT_KEY, 'yes');

export const sayNo = (invitation: Invitation): void =>
  remember(SAID_NO_KEY, [...new Set([...saidNo(), invitation])].join(' '));

/** Chrome's own question. Whatever somebody answers there, ypuf doesn't ask again. */
export async function addIcon(): Promise<void> {
  const asking = installPrompt;
  installPrompt = null;
  sayNo('icon');
  await asking?.prompt();
}

/** For whoever opens ypuf from the icon. Nothing happens anywhere else. */
export function showOnIcon(count: number): void {
  if (!('setAppBadge' in navigator) || !isInstalled()) return;
  navigator.setAppBadge(count).catch(() => {
    // An iPhone refuses until somebody allows notifications.
  });
}
