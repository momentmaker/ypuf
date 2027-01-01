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
  /** Stays here once they're off, so that the next address takes the place of this one. */
  isOn: boolean;
  /** They tapped "Sign out", and the answer may have got lost. */
  isLeaving?: boolean;
}

const KEPT_KEY = 'ypuf.notifications';

const readKept = (): Kept | null => JSON.parse(localStorage.getItem(KEPT_KEY) ?? 'null') as Kept | null;

const keep = (kept: Kept): void => localStorage.setItem(KEPT_KEY, JSON.stringify(kept));

async function subscriptionHere(): Promise<PushSubscription | null> {
  if (!canNotify()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Always a new address, because one that was lying around may be dead, or belong to an old key of ypuf. */
async function subscribe(publicKey: string): Promise<PushSubscription> {
  await navigator.serviceWorker.register('/sw.js');
  const { pushManager } = await navigator.serviceWorker.ready;
  await (await pushManager.getSubscription())?.unsubscribe();
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
}

async function tellServer(
  subscription: PushSubscription,
  userId: string,
  { isQuiet }: { isQuiet: boolean },
): Promise<void> {
  const { endpoint, keys } = subscription.toJSON();
  const before = readKept()?.endpoint;
  await op('turn_on_notifications', {
    endpoint,
    publicKey: keys?.p256dh,
    authSecret: keys?.auth,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    isQuiet,
    ...(before !== undefined && { replaces: before }),
  });
  keep({ userId, endpoint: subscription.endpoint, isOn: true });
}

/** Google takes up to ten seconds or so until it knows a new browser. */
const MS_BETWEEN_TRIES = [2000, 3000, 5000, 8000];

/** On means that the first notification got through. */
async function tellOnceKnown(subscription: PushSubscription, userId: string): Promise<void> {
  for (const wait of MS_BETWEEN_TRIES) {
    try {
      return await tellServer(subscription, userId, { isQuiet: false });
    } catch (error) {
      if (!(error instanceof ApiError && error.code === 'conflict')) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  await tellServer(subscription, userId, { isQuiet: false });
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
    await tellOnceKnown(subscription, userId);
  } catch (error) {
    await subscription.unsubscribe();
    throw error;
  }
}

/** Ends it in this browser. The server notices the next time it sends something. */
async function endHere(): Promise<string | null> {
  const subscription = await subscriptionHere();
  await subscription?.unsubscribe();
  const kept = readKept();
  if (kept) keep({ userId: kept.userId, endpoint: kept.endpoint, isOn: false });
  return subscription?.endpoint ?? null;
}

async function turnOff(): Promise<void> {
  const endpoint = await endHere();
  if (endpoint === null) return;
  await op('turn_off_notifications', { endpoint }).catch((error: unknown) => {
    // They were off on the server already.
    if (!(error instanceof ApiError && error.code === 'conflict')) throw error;
  });
}

/** Signs somebody out, and ends their notifications here, so that the next person doesn't see them. */
export async function endAfter(leave: () => Promise<unknown>): Promise<void> {
  const kept = readKept();
  if (kept) keep({ ...kept, isLeaving: true });
  await leave();
  await endHere().catch(console.error);
}

/** For the page that somebody sees when they are signed out. Whoever only stayed away for a while keeps theirs. */
export async function endForWhoLeft(): Promise<void> {
  if (readKept()?.isLeaving) await endHere();
}

/** Browsers change their address once in a while, and don't say so. */
export async function keepNotifying(userId: string): Promise<void> {
  const kept = readKept();
  if (!kept?.isOn || !canNotify()) return;
  if (kept.userId !== userId) {
    await endHere();
    return;
  }
  keep({ userId, endpoint: kept.endpoint, isOn: true });
  if (Notification.permission !== 'granted') return;
  const now = await subscriptionHere();
  if (now?.endpoint === kept.endpoint) return;
  const { publicKey } = await op<Reads['get_notifications']>('get_notifications', { endpoint: null });
  await tellServer(now ?? (await subscribe(publicKey)), userId, { isQuiet: true });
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
