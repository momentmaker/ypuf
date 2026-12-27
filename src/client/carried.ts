import { useEffect, useRef } from 'react';

/** Where files that somebody picked in one place get used. */
type Use = 'lease' | 'statement';

const carried = new Map<string, File[]>();
const listeners = new Set<() => void>();

const keyOf = (use: Use, clusterId: string) => `${use} ${clusterId}`;

/** Takes files along to the page that knows what to do with them, for one group of rentals or for any. */
export function carry(use: Use, files: File[], clusterId = ''): void {
  carried.set(keyOf(use, clusterId), files);
  for (const listener of listeners) listener();
}

/** Hands them over once. */
export function takeCarried(use: Use, clusterId = ''): File[] | null {
  const key = keyOf(use, clusterId);
  const files = carried.get(key) ?? null;
  carried.delete(key);
  return files;
}

/** Also while the page is open already. */
export function useCarried(use: Use, onArrive: (files: File[]) => void, clusterId?: string): void {
  const latest = useRef(onArrive);
  latest.current = onArrive;
  useEffect(() => {
    const look = () => {
      const files = takeCarried(use, clusterId);
      if (files) latest.current(files);
    };
    look();
    listeners.add(look);
    return () => {
      listeners.delete(look);
    };
  }, [use, clusterId]);
}
