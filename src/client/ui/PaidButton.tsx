import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { useAction } from '../data.ts';
import type { Finished } from './NeedAction.tsx';

interface PaidButtonProps {
  leaseId: string;
  /** All that is open. */
  amount: string;
  today: string;
  /** Whose rent, for people who can't see which row it is in. */
  about?: string;
  /** Whether it's the first thing to do here. */
  isMain?: boolean;
  onFinish: (finished: Finished) => void;
}

/** Records the whole open amount as paid today, and says how to take it back. */
export function PaidButton({ leaseId, amount, today, about, isMain = true, onFinish }: PaidButtonProps) {
  const pay = useAction(async () => {
    const { id: entryId } = await op('record_payment', { leaseId, paidOn: today, amount });
    onFinish({ words: t`Rent is in`, undo: () => op('delete_rent_entry', { entryId }) });
  });
  return (
    <>
      <button
        type="button"
        className={isMain ? 'do' : 'text-button'}
        disabled={pay.isBusy}
        aria-label={about ? t`It’s paid: ${about}` : undefined}
        onClick={() => pay.run()}
      >
        {pay.isBusy ? t`Saving…` : t`It’s paid`}
      </button>
      {pay.error && (
        <span className="problem" role="alert">
          {pay.error.message}
        </span>
      )}
    </>
  );
}
