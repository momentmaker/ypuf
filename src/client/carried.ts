import { useEffect, useRef } from 'react';

/** Where files that somebody picked in one place get used. */
type Use = 'lease' | 'statement';

const carried = new Map<Use, File[]>();
const listeners = new Set<() => void>();

/** Takes files along to the page that knows what to do with them. */
export function carry(use: Use, files: File[]): void {
  carried.set(use, files);
  for (const listener of listeners) listener();
}

/** Hands them over once, also when the page is open already. */
export function useCarried(use: Use, onArrive: (files: File[]) => void): void {
  const latest = useRef(onArrive);
  latest.current = onArrive;
  useEffect(() => {
    const look = () => {
      const files = carried.get(use);
      carried.delete(use);
      if (files) latest.current(files);
    };
    look();
    listeners.add(look);
    return () => {
      listeners.delete(look);
    };
  }, [use]);
}
