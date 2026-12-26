import { createContext, type ReactNode, use, useMemo, useState } from 'react';
import { ASKS, type Ask, HABITS, type Habit, LAWN } from './data.ts';

interface Done {
  ask: Ask;
  words: string;
}

interface Sample {
  waiting: Ask[];
  done: Done[];
  finish: (ask: Ask, words: string) => void;
  undo: () => void;
  habits: Habit[];
  turn: (id: string, isOn: boolean) => void;
  isAdding: boolean;
  setAdding: (isAdding: boolean) => void;
  /** What somebody typed into the box and saved. */
  note: string | null;
  setNote: (note: string | null) => void;
}

const SampleContext = createContext<Sample | null>(null);

export function useSample(): Sample {
  const sample = use(SampleContext);
  if (!sample) throw new Error('useSample needs a SampleProvider above it');
  return sample;
}

export function SampleProvider({ children }: { children: ReactNode }) {
  const [done, setDone] = useState<Done[]>([]);
  const [turned, setTurned] = useState<Record<string, boolean>>({});
  const [isAdding, setAdding] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const sample = useMemo((): Sample => {
    const hasLawn = done.some(({ ask, words }) => ask.id === 'lawn' && words === ask.done);
    return {
      waiting: ASKS.filter(({ id }) => !done.some(({ ask }) => ask.id === id)),
      done,
      finish: (ask, words) => setDone((all) => [...all, { ask, words }]),
      undo: () => setDone((all) => all.slice(0, -1)),
      habits: [...(hasLawn ? [LAWN] : []), ...HABITS].map((habit) => ({
        ...habit,
        isOn: turned[habit.id] ?? habit.isOn,
      })),
      turn: (id, isOn) => setTurned((all) => ({ ...all, [id]: isOn })),
      isAdding,
      setAdding,
      note,
      setNote,
    };
  }, [done, turned, isAdding, note]);
  return <SampleContext value={sample}>{children}</SampleContext>;
}
