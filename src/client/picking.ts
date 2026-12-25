import { useState } from 'react';

export interface Picking<Item> {
  isOn: boolean;
  /** Only what is still there, in the order it's shown. */
  picked: Item[];
  has: (id: string) => boolean;
  toggle: (id: string) => void;
  start: () => void;
  all: () => void;
  stop: () => void;
}

/** Picks several things from a list, to do one thing with all of them. */
export function usePicking<Item extends { id: string }>(items: readonly Item[]): Picking<Item> {
  const [ids, setIds] = useState<ReadonlySet<string> | null>(null);
  return {
    isOn: ids !== null,
    picked: items.filter(({ id }) => ids?.has(id)),
    has: (id) => ids?.has(id) ?? false,
    toggle: (id) =>
      setIds((now) => {
        const next = new Set(now);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    start: () => setIds(new Set()),
    all: () => setIds(new Set(items.map(({ id }) => id))),
    stop: () => setIds(null),
  };
}
