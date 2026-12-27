import { useEffect, useState } from 'react';

const PAUSE_MS = 500;

/** What someone typed, once they stop for a moment. */
export function useSettled(typed: string, pause = PAUSE_MS): string {
  const [settled, setSettled] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(typed), pause);
    return () => clearTimeout(timer);
  }, [typed, pause]);
  return settled;
}
