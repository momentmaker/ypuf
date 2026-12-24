import { useRef, useState } from 'react';
import { dollars, toCents } from '../../shared/money.ts';
import type { Expense } from '../../shared/records.ts';
import { plural, t } from '../../shared/translate.ts';
import { op, upload } from '../api.ts';
import { useAction, useRead } from '../data.ts';
import { tx } from '../rich.tsx';
import { Confirm } from './Confirm.tsx';
import { Problem } from './Field.tsx';
import { FilePicker } from './FilePicker.tsx';
import { FileThumb, fileUrl } from './FileThumb.tsx';
import { Icon, LitWindow } from './Icon.tsx';

/** Improvements lower the tax on a sale years later, so the home screen asks for their receipts. */
const isMissing = ({ category, amount, noReceipt }: Expense) =>
  category === 'improvement' && !noReceipt && toCents(amount) > 0;

/** What an expense has as proof, in the space of one table cell. */
export function Receipts({ expense, canWrite }: { expense: Expense; canWrite: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isOpen, setOpen] = useState(false);
  const add = useAction((files: File[]) =>
    Promise.all(
      files.map((file) =>
        upload(file, { clusterId: expense.clusterId, kind: 'receipt', expenseId: expense.id }),
      ),
    ),
  );
  const title = expense.vendor ? `${dollars(expense.amount)}, ${expense.vendor}` : dollars(expense.amount);

  if (expense.fileCount === 0) {
    if (!canWrite) return null;
    return (
      <>
        {isMissing(expense) && <LitWindow />}
        <FilePicker className="text-button quiet" isBusy={add.isBusy} isMultiple onPick={add.run}>
          <span>
            {tx`Add${<span className="spelled-out"> {t`receipt`}</span>}${<span className="unseen"> {tx`for ${title}`}</span>}`}
          </span>
        </FilePicker>
        <Problem error={add.error} />
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        className="text-button quiet has-receipt"
        aria-label={`${title}: ${plural(expense.fileCount, 'receipt')}`}
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <Icon name="receipt" size={20} />
        {expense.fileCount > 1 && expense.fileCount}
      </button>
      <dialog
        ref={dialog}
        className="dialog wide"
        aria-label={t`Receipts for ${title}`}
        onClose={() => setOpen(false)}
      >
        <h2>{title}</h2>
        {isOpen && <ReceiptList expense={expense} canWrite={canWrite} />}
        <Problem error={add.error} />
        <div className="choices">
          {canWrite && (
            <FilePicker
              className="button quiet"
              isBusy={add.isBusy}
              isMultiple
              onPick={add.run}
            >{t`Add another`}</FilePicker>
          )}
          <button
            type="button"
            className="text-button"
            onClick={() => dialog.current?.close()}
          >{t`Close`}</button>
        </div>
      </dialog>
    </>
  );
}

function ReceiptList({ expense, canWrite }: { expense: Expense; canWrite: boolean }) {
  const { data: files, error } = useRead('list_files', {
    clusterId: expense.clusterId,
    expenseId: expense.id,
  });
  return (
    <>
      <ul className="receipts">
        {files?.map((file) => (
          <li key={file.id}>
            <a href={fileUrl(file.id)} target="_blank" rel="noreferrer">
              <FileThumb file={file} />
              {file.name}
            </a>
            {canWrite && (
              <Confirm
                label={t`Delete`}
                question={t`Delete this receipt?`}
                yes={t`Delete it`}
                onYes={() => op('delete_file', { fileId: file.id })}
              >
                {tx`${file.name} will be gone for good. The expense stays.`}
              </Confirm>
            )}
          </li>
        ))}
      </ul>
      <Problem error={error} />
    </>
  );
}
