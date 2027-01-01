import { useEffect, useState } from 'react';
import { t } from '../shared/translate.ts';
import { useAccount } from './account.tsx';
import { ApiError, op, type Reads } from './api.ts';
import { type Action, useAction, useRead } from './data.ts';
import { canNotify, isInstalled, isIphone, noteChange, useDevice } from './phone.ts';

/** Who turned them on here, and the address that this browser had then. */
interface Kept {
  userId: string;
  endpoint: string;
}

const KEPT_KEY = 'ypuf.notifications';

const readKept = (): Kept | null => JSON.parse(localStorage.getItem(KEPT_KEY) ?? 'null') as Kept | null;

const keep = (kept: Kept): void => localStorage.setItem(KEPT_KEY, JSON.stringify(kept));

async function subscriptionHere(): Promise<PushSubscription | null> {
  if (!canNotify()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

const toBase64Url = (bytes: ArrayBuffer): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

async function subscribe(publicKey: string): Promise<PushSubscription> {
  await navigator.serviceWorker.register('/sw.js');
  const { pushManager } = await navigator.serviceWorker.ready;
  const old = await pushManager.getSubscription();
  const oldKey = old?.options.applicationServerKey;
  // ypuf has another key by now, and this browser only takes what comes with the one it knows.
  if (oldKey && toBase64Url(oldKey) !== publicKey) await old.unsubscribe();
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
}

/** Says whether the first notification is on its way. */
async function tellServer(
  subscription: PushSubscription,
  userId: string,
  replaces?: string,
): Promise<boolean> {
  const { endpoint, keys } = subscription.toJSON();
  const { saidHello } = await op<{ saidHello: boolean }>('turn_on_notifications', {
    endpoint,
    publicKey: keys?.p256dh,
    authSecret: keys?.auth,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(replaces !== undefined && { replaces }),
  });
  keep({ userId, endpoint: subscription.endpoint });
  return saidHello;
}

/** Google takes up to ten seconds or so until it knows a new browser. */
const MS_BETWEEN_TRIES = [3000, 6000, 12_000, 24_000];

/** They are on already. This is only for the first one, which shows that it works. */
async function sayHelloLater(subscription: PushSubscription, userId: string): Promise<void> {
  for (const wait of MS_BETWEEN_TRIES) {
    await new Promise((resolve) => setTimeout(resolve, wait));
    if (readKept()?.endpoint !== subscription.endpoint) return;
    if (await tellServer(subscription, userId)) return;
  }
}

/** Asks the phone first, because it only lets ypuf ask right after a tap. */
async function turnOn(userId: string, publicKey: string): Promise<void> {
  const answer = await Notification.requestPermission();
  noteChange();
  if (answer !== 'granted') return;
  const subscription = await subscribe(publicKey).catch((error: unknown) => {
    console.error(error);
    throw new ApiError(
      'unavailable',
      t`This browser didn’t turn them on. Brave, for one, first wants “Use Google services for push messaging” in its privacy settings.`,
    );
  });
  try {
    if (!(await tellServer(subscription, userId))) {
      void sayHelloLater(subscription, userId).catch(console.error);
    }
  } catch (error) {
    await subscription.unsubscribe();
    throw error;
  }
}

/**
 * Ends it in this browser only, for somebody who just signed out, so that the next person here doesn't see what was
 * meant for them. The server notices the next time it sends something. Returns the address that is gone.
 */
export async function forgetNotifications(): Promise<string | null> {
  const subscription = await subscriptionHere();
  await subscription?.unsubscribe();
  localStorage.removeItem(KEPT_KEY);
  return subscription?.endpoint ?? null;
}

async function turnOff(): Promise<void> {
  const endpoint = await forgetNotifications();
  if (endpoint === null) return;
  await op('turn_off_notifications', { endpoint }).catch((error: unknown) => {
    // They were off on the server already.
    if (!(error instanceof ApiError && error.code === 'conflict')) throw error;
  });
}

/** Browsers change their address once in a while, and don't say so. */
export async function keepNotifying(userId: string): Promise<void> {
  const kept = readKept();
  if (!kept || !canNotify()) return;
  if (kept.userId !== userId) {
    await forgetNotifications();
    return;
  }
  if (Notification.permission !== 'granted') return;
  const now = await subscriptionHere();
  if (now?.endpoint === kept.endpoint) return;
  const { publicKey } = await op<Reads['get_notifications']>('get_notifications', { endpoint: null });
  await tellServer(now ?? (await subscribe(publicKey)), userId, kept.endpoint);
}

export interface Notifications {
  /** Why there is nothing to turn on: an iPhone wants the icon first, somebody blocked them, or it can't be done. */
  problem: 'needs icon' | 'blocked' | 'impossible' | null;
  /** Undefined until the server has said. */
  isOn: boolean | undefined;
  turn: Action<[isOn: boolean]>;
}

export function useNotifications(): Notifications {
  const { id: userId } = useAccount().user;
  const { mayNotify } = useDevice();
  // Undefined until this browser has said.
  const [endpoint, setEndpoint] = useState<string | null>();
  const look = async () => setEndpoint((await subscriptionHere())?.endpoint ?? null);
  useEffect(() => {
    subscriptionHere().then((here) => setEndpoint(here?.endpoint ?? null), console.error);
  }, []);
  const { data } = useRead('get_notifications', endpoint === undefined ? null : { endpoint });
  const [publicKey, setPublicKey] = useState<string>();
  if (data && data.publicKey !== publicKey) setPublicKey(data.publicKey);
  const turn = useAction(async (isOn: boolean) => {
    if (!isOn) await turnOff();
    else if (publicKey !== undefined) await turnOn(userId, publicKey);
    await look();
  });
  const problem =
    mayNotify === 'denied'
      ? 'blocked'
      : mayNotify !== null
        ? null
        : isIphone() && !isInstalled()
          ? 'needs icon'
          : 'impossible';
  return { problem, isOn: data?.isOn, turn };
}

/** The demo sends nothing anywhere, so this one stays on the device. */
export async function showExample(): Promise<void> {
  const answer = await Notification.requestPermission();
  noteChange();
  if (answer !== 'granted') return;
  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;
  await registration.showNotification(t`Can’t wait: ${t`Water under the kitchen sink`}`, {
    body: t`From ${'Dana'} at ${'2210 Oakline Ave'}`,
    icon: '/icon-192.png',
    data: { navigate: `${location.origin}/repairs` },
  });
}
