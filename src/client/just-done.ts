import { useSyncExternalStore } from 'react';

export interface JustDone {
  words: string;
  /** Leave out for something that can't be taken back, such as that it failed. */
  undo?: () => Promise<unknown>;
  /** Where somebody can see it, when that's another page. */
  to?: string;
  /** What it was about, for when that gets undone somewhere else. */
  ids?: readonly string[];
}

const MS_TO_CHANGE_YOUR_MIND = 12_000;

let last: JustDone | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: JustDone | null): void {
  clearTimeout(timer);
  last = next;
  if (next) timer = setTimeout(() => set(null), MS_TO_CHANGE_YOUR_MIND);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** What was done a moment ago, on whichever page. */
export const lastDone = (): JustDone | null => last;

export const useJustDone = (): JustDone | null => useSyncExternalStore(subscribe, lastDone);

export const noteDone = (done: JustDone): void => set(done);

/** Something newer stays. */
export function forgetJustDone(done: JustDone): void {
  if (last === done) set(null);
}

/** Takes the note away when it was about one of these. */
export function forgetAbout(ids: readonly string[]): void {
  if (last?.ids?.some((id) => ids.includes(id))) set(null);
}
