import { Link } from 'react-router';
import type { BillNeed, Need } from '../../shared/home.ts';
import { NEED_PAGES } from '../../shared/need-words.ts';
import type { FileRecord } from '../../shared/records.ts';
import { t } from '../../shared/translate.ts';
import { op } from '../api.ts';
import { enterAmountPath, leaveTaxToLender } from '../bills.ts';
import { useAction } from '../data.ts';
import { finishedWords } from '../street/words.ts';
import { upload } from '../uploads.ts';
import { AnswerOffer } from './AnswerOffer.tsx';
import { CameraOrFile } from './CameraOrFile.tsx';
import { Problem } from './Field.tsx';
import { PaidButton } from './PaidButton.tsx';
import { RemindByText } from './RemindByText.tsx';

export interface Finished {
  words: string;
  /** Null for what can't be taken back, such as a text. */
  undo: (() => Promise<unknown>) | null;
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
  /** Below the street, where the answer that is ready comes first. */
  isAsked?: boolean;
  onFinish: (finished: Finished) => void;
}

/** The one thing to do about a need. Tells the parent how to take it back. */
export function NeedAction({
  need,
  clusterId,
  propertyId,
  today,
  isAsked = false,
  onFinish,
}: NeedActionProps) {
  const finish = useAction(async (work: () => Promise<Finished>) => onFinish(await work()));

  if (need.kind === 'offer') return <AnswerOffer need={need} clusterId={clusterId} onFinish={onFinish} />;

  if (need.kind === 'request') {
    return <Link className="do" to={`/approvals/${need.id}`}>{t`Review`}</Link>;
  }

  if (need.kind === 'rent' && need.amount !== null) {
    const { reminder } = need;
    const canText = reminder !== undefined && reminder.phones.length > 0;
    if (isAsked && canText) {
      return (
        <>
          <RemindByText leaseId={need.recordId} {...reminder} isMain onFinish={onFinish} />
          <PaidButton
            leaseId={need.recordId}
            amount={need.amount}
            today={today}
            isMain={false}
            onFinish={onFinish}
          />
        </>
      );
    }
    return (
      <>
        <PaidButton leaseId={need.recordId} amount={need.amount} today={today} onFinish={onFinish} />
        {canText ? (
          <RemindByText leaseId={need.recordId} {...reminder} />
        ) : (
          <Link className="text-button" to={NEED_PAGES.rent.path(need.recordId)}>{t`See the lease`}</Link>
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
        await leaveTaxToLender(clusterId, propertyId);
        return { words: t`Your lender pays it`, undo: () => payItMyself(need, propertyId) };
      };
      return (
        <>
          <Link className="do" to={enterAmountPath(propertyId, need.id)}>{t`Enter amount`}</Link>
          {need.isAdded && (
            <button
              type="button"
              className="text-button"
              disabled={finish.isBusy}
              onClick={() => finish.run(leaveToLender)}
            >{t`My lender pays`}</button>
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
          {finish.isBusy ? t`Saving…` : t`Mark as paid`}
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
    return { words: t`OK, no receipt`, undo };
  };
  return (
    <>
      <CameraOrFile
        className="do"
        camera={t`Snap a receipt`}
        saved={t`A saved receipt`}
        isBusy={finish.isBusy}
        onPick={([file]) => file && finish.run(() => attach(file))}
      >{t`Add receipt`}</CameraOrFile>
      <button
        type="button"
        className="text-button"
        disabled={finish.isBusy}
        onClick={() => finish.run(giveUp)}
      >{t`Don’t have it`}</button>
      <Problem error={finish.error} />
    </>
  );
}
