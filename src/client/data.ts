import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { t } from '../shared/translate.ts';
import { ApiError, type Input, op, type Reads } from './api.ts';

interface Entry {
  data?: unknown;
  error?: ApiError;
}

const NOTHING: Entry = {};

const entries = new Map<string, Entry>();
const latestRequest = new Map<string, symbol>();
const mounted = new Map<string, number>();
const listeners = new Set<() => void>();
/** Goes up whenever something loaded, for those who read several things at once. */
let version = 0;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function store(key: string, entry: Entry): void {
  entries.set(key, entry);
  version += 1;
  for (const listener of listeners) listener();
}

const keyOf = (name: keyof Reads, input: Input) => JSON.stringify([name, input]);

const ACCOUNT_KEY = keyOf('get_account', {});

export function asApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  console.error(error);
  return new ApiError('internal', t`Something went wrong. Reload the page and try again.`);
}

/** The account is what the app checks to decide whether to show the sign-in page. */
function noticeSignedOut(error: ApiError): void {
  if (error.code === 'unauthenticated') store(ACCOUNT_KEY, { error });
}

async function load(key: string): Promise<void> {
  const [name, input] = JSON.parse(key) as [keyof Reads, Input];
  const request = Symbol(key);
  latestRequest.set(key, request);
  const isLatest = () => latestRequest.get(key) === request;
  try {
    const data = await op<unknown>(name, input);
    if (isLatest()) store(key, { data });
  } catch (thrown) {
    const error = asApiError(thrown);
    noticeSignedOut(error);
    if (isLatest()) store(key, { ...entries.get(key), error });
  }
}

/** Loads it now, and again whenever the screen does. Returns how to stop. */
function keepLoaded(key: string): () => void {
  mounted.set(key, (mounted.get(key) ?? 0) + 1);
  void load(key);
  return () => {
    const left = (mounted.get(key) ?? 1) - 1;
    if (left === 0) mounted.delete(key);
    else mounted.set(key, left);
  };
}

/** Shows what was loaded last time at once, then what is true now. A null input means don't load yet. */
export function useRead<Name extends keyof Reads>(
  name: Name,
  input: Input | null = {},
): { data: Reads[Name] | undefined; error: ApiError | undefined; reload: () => void } {
  const key = input === null ? null : keyOf(name, input);
  const entry = useSyncExternalStore(subscribe, () =>
    key === null ? NOTHING : (entries.get(key) ?? NOTHING),
  );
  useEffect(() => {
    if (key !== null) return keepLoaded(key);
  }, [key]);
  const reload = useCallback(() => {
    if (key !== null) void load(key);
  }, [key]);
  return { data: entry.data as Reads[Name] | undefined, error: entry.error, reload };
}

const BETWEEN_KEYS = '\n';

/** The same read for each of several things, such as every cluster, in their order. */
export function useReadEach<Name extends keyof Reads>(
  name: Name,
  inputs: Input[],
): { data: Reads[Name] | undefined; error: ApiError | undefined }[] {
  const keys = inputs.map((input) => keyOf(name, input)).join(BETWEEN_KEYS);
  useSyncExternalStore(subscribe, () => version);
  const all = keys === '' ? [] : keys.split(BETWEEN_KEYS);
  useEffect(() => {
    const stops = (keys === '' ? [] : keys.split(BETWEEN_KEYS)).map(keepLoaded);
    return () => {
      for (const stop of stops) stop();
    };
  }, [keys]);
  return all.map((key) => {
    const { data, error } = entries.get(key) ?? NOTHING;
    return { data: data as Reads[Name] | undefined, error };
  });
}

const WEATHER_KEY = keyOf('get_weather', {});

/**
 * Loads everything on the screen again. Finishes when the screen is up to date, except for the weather: that asks the
 * National Weather Service, which can take many seconds.
 */
export async function refresh(): Promise<void> {
  const loading = [...mounted.keys()].map((key) => ({ key, isDone: load(key) }));
  await Promise.all(loading.filter(({ key }) => key !== WEATHER_KEY).map(({ isDone }) => isDone));
}

/** For what `get_weather` itself says, such as who was told about a freeze. */
export async function refreshWithWeather(): Promise<void> {
  await Promise.all([...mounted.keys()].map(load));
}

/** For something that closes once it's saved. The page behind it catches up by itself. */
export async function refreshSoon(): Promise<void> {
  void refresh();
}

/** Something was saved without `useAction`. What is on the screen loads again, and the rest is forgotten. */
export function freshen(name: keyof Reads, isAbout: (input: Input) => boolean): void {
  for (const key of [...entries.keys()]) {
    const [read, input] = JSON.parse(key) as [keyof Reads, Input];
    if (read !== name || !isAbout(input)) continue;
    if (mounted.has(key)) void load(key);
    else entries.delete(key);
  }
}

export function forgetEverything(): void {
  entries.clear();
  latestRequest.clear();
}

export interface Action<Args extends unknown[]> {
  /** Resolves to false when it failed. The reason is in `error`. */
  run: (...args: Args) => Promise<boolean>;
  isBusy: boolean;
  error: ApiError | null;
  clearError: () => void;
}

/** Runs a change, brings the screen up to date, and keeps the reason if it failed. */
export function useAction<Args extends unknown[]>(
  change: (...args: Args) => Promise<unknown>,
  afterwards: () => Promise<void> = refresh,
): Action<Args> {
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const run = async (...args: Args) => {
    setBusy(true);
    setError(null);
    try {
      await change(...args);
      await afterwards();
      return true;
    } catch (thrown) {
      const failure = asApiError(thrown);
      noticeSignedOut(failure);
      setError(failure);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { run, isBusy, error, clearError: () => setError(null) };
}
