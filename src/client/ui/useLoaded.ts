import { useEffect, useState } from 'react';
import { t } from '../../shared/translate.ts';
import { ApiError } from '../api.ts';

interface Loaded<Value> {
  value: Value | null;
  /** Why there is nothing to show. */
  problem: string | null;
  setValue: (value: Value) => void;
}

/** Loads something for a person without an account, once for each address. */
export function useLoaded<Value>(key: string, load: (key: string) => Promise<Value>): Loaded<Value> {
  const [value, setValue] = useState<Value | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let isCurrent = true;
    setValue(null);
    setProblem(null);
    load(key).then(
      (found) => {
        if (isCurrent) setValue(found);
      },
      (thrown: unknown) => {
        if (!isCurrent) return;
        setProblem(thrown instanceof ApiError ? thrown.message : t`Something went wrong. Reload the page.`);
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [key, load]);
  return { value, problem, setValue };
}
