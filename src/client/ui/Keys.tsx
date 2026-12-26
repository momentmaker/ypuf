import { type FormEvent, useState } from 'react';
import type { LeaseDetail } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import { Problem } from './Field.tsx';

interface KeysProps {
  leaseId: string;
  keys: NonNullable<LeaseDetail['keys']>;
  canWrite: boolean;
}

/** How many there were, for the day they come back. */
export function Keys({ leaseId, keys: { on, note }, canWrite }: KeysProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const save = useAction(async () => {
    await op('check_move_in', { leaseId, what: 'keys', on, note: typed?.trim() || null });
    setTyped(null);
  });
  if (typed === null) {
    return (
      <>
        {note}{' '}
        {canWrite && (
          <button type="button" className="text-button" onClick={() => setTyped(note ?? '')}>
            {note === null ? t`Write down how many` : t`Change`}
          </button>
        )}
      </>
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run();
  };
  return (
    <form className="one-line" onSubmit={submit}>
      <input
        className="input"
        aria-label={t`What they got`}
        placeholder={t`2 keys and 1 garage remote`}
        maxLength={200}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <button type="submit" className="button quiet" disabled={save.isBusy}>
        {save.isBusy ? t`Saving…` : t`Save`}
      </button>
      <Problem error={save.error} />
    </form>
  );
}
