import { useCallback, useEffect, useState } from 'react';
import { t } from '../../shared/translate.ts';
import { ApiError } from '../api.ts';

interface Loaded<Value> {
  value: Value | null;
  /** Why there is nothing to show. */
  problem: string | null;
  setValue: (value: Value) => void;
}

interface State<Value> {
  key: string;
  value: Value | null;
  problem: string | null;
}

/** Loads something for a person without an account, once for each address. */
export function useLoaded<Value>(key: string, load: (key: string) => Promise<Value>): Loaded<Value> {
  // What was loaded for another address is never shown for this one, not even for a moment.
  const [state, setState] = useState<State<Value>>({ key, value: null, problem: null });
  const { value, problem } = state.key === key ? state : { value: null, problem: null };
  const setValue = useCallback((next: Value) => setState({ key, value: next, problem: null }), [key]);
  useEffect(() => {
    let isCurrent = true;
    load(key).then(
      (found) => {
        if (isCurrent) setState({ key, value: found, problem: null });
      },
      (thrown: unknown) => {
        if (!isCurrent) return;
        const reason =
          thrown instanceof ApiError ? thrown.message : t`Something went wrong. Reload the page.`;
        setState({ key, value: null, problem: reason });
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [key, load]);
  return { value, problem, setValue };
}
