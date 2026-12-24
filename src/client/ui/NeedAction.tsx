import { Link } from 'react-router';
import type { BillNeed, Need } from '../../shared/home.ts';
import { NEED_PAGES } from '../../shared/need-words.ts';
import type { FileRecord } from '../../shared/records.ts';
import { op, upload } from '../api.ts';
import { enterAmountPath } from '../bills.ts';
import { useAction } from '../data.ts';
import { finishedWords } from '../street/words.ts';
import { Problem } from './Field.tsx';
import { FilePicker } from './FilePicker.tsx';
import { PaidButton } from './PaidButton.tsx';
import { RemindByText } from './RemindByText.tsx';

export interface Finished {
  words: string;
  undo: () => Promise<unknown>;
}

/** Puts back the bill that went away when the lender was said to pay it. */
async function payItMyself({ title, category, due, estimate }: BillNeed, propertyId: string): Promise<void> {
  await op('set_tax_payer', { propertyId, lenderPays: false });
  await op('create_bill', { propertyId, title, category, dueOn: due, estimate });
}

interface NeedActionProps {
  need: Need;
  clusterId: string;
  propertyId: string;
  today: string;
  onFinish: (finished: Finished) => void;
}

/** The one thing to do about a need. Tells the parent how to take it back. */
export function NeedAction({ need, clusterId, propertyId, today, onFinish }: NeedActionProps) {
  const finish = useAction(async (work: () => Promise<Finished>) => onFinish(await work()));

  if (need.kind === 'request') {
    return (
      <Link className="do" to={`/approvals/${need.id}`}>
        Review
      </Link>
    );
  }

  if (need.kind === 'rent' && need.amount !== null) {
    return (
      <>
        <PaidButton leaseId={need.recordId} amount={need.amount} today={today} onFinish={onFinish} />
        {need.reminder && need.reminder.phones.length > 0 ? (
          <RemindByText leaseId={need.recordId} {...need.reminder} />
        ) : (
          <Link className="text-button" to={NEED_PAGES.rent.path(need.recordId)}>
            See the lease
          </Link>
        )}
      </>
    );
  }

  if (need.kind !== 'bill' && need.kind !== 'receipt') {
    const { path, action } = NEED_PAGES[need.kind];
    return (
      <Link className="do" to={path(need.recordId)}>
        {action}
      </Link>
    );
  }

  if (need.kind === 'bill') {
    if (need.amount === null) {
      const leaveToLender = async () => {
        await op('set_tax_payer', { propertyId, lenderPays: true });
        return { words: 'Your lender pays it', undo: () => payItMyself(need, propertyId) };
      };
      return (
        <>
          <Link className="do" to={enterAmountPath(propertyId, need.id)}>
            Enter amount
          </Link>
          {need.category === 'taxes' && (
            <button
              type="button"
              className="text-button"
              disabled={finish.isBusy}
              onClick={() => finish.run(leaveToLender)}
            >
              My lender pays
            </button>
          )}
          <Problem error={finish.error} />
        </>
      );
    }
    const pay = async () => {
      const { expenseId } = await op<{ expenseId: string }>('pay_bill', { billId: need.id, paidOn: today });
      return { words: finishedWords(need), undo: () => op('delete_expense', { expenseId }) };
    };
    return (
      <>
        <button type="button" className="do" disabled={finish.isBusy} onClick={() => finish.run(pay)}>
          {finish.isBusy ? 'Saving…' : 'Mark as paid'}
        </button>
        <Problem error={finish.error} />
      </>
    );
  }

  const attach = async (file: File) => {
    const { id }: FileRecord = await upload(file, { clusterId, kind: 'receipt', expenseId: need.id });
    return { words: finishedWords(need), undo: () => op('delete_file', { fileId: id }) };
  };
  const giveUp = async () => {
    await op('update_expense', { expenseId: need.id, noReceipt: true });
    const undo = () => op('update_expense', { expenseId: need.id, noReceipt: false });
    return { words: 'OK, no receipt', undo };
  };
  return (
    <>
      <FilePicker
        className="do"
        isBusy={finish.isBusy}
        onPick={([file]) => file && finish.run(() => attach(file))}
      >
        Add receipt
      </FilePicker>
      <button
        type="button"
        className="text-button"
        disabled={finish.isBusy}
        onClick={() => finish.run(giveUp)}
      >
        Don’t have it
      </button>
      <Problem error={finish.error} />
    </>
  );
}
