import { t } from '../../shared/translate.ts';
import { ApiError } from '../api.ts';
import { asApiError, refresh, useAction } from '../data.ts';
import { sendAll } from '../many.ts';
import { upload } from '../uploads.ts';
import { FilePicker } from './FilePicker.tsx';
import { Icon } from './Icon.tsx';
import './new-receipts.css';

/** Sends receipts to an expense that is in the books already, so a failure never adds the expense twice. */
export function useNewReceipts(clusterId: string) {
  return useAction(async (receipts: File[], expenseId: string) => {
    try {
      await sendAll(receipts, (file) => upload(file, { clusterId, kind: 'receipt', expenseId }));
    } catch (thrown) {
      await refresh();
      const { code, message } = asApiError(thrown);
      throw new ApiError(
        code,
        t`The expense is in, but not its receipt. ${message} Add it again in the Receipt column.`,
      );
    }
  });
}

interface NewReceiptsProps {
  receipts: File[];
  onChange: (receipts: File[]) => void;
  isSending: boolean;
}

/** The receipts of an expense that somebody is still typing in. They go along when it's added. */
export function NewReceipts({ receipts, onChange, isSending }: NewReceiptsProps) {
  return (
    <div className="new-receipts">
      {receipts.map((file, i) => (
        <span key={`${i} ${file.name}`} className="new-receipt">
          <Icon name="receipt" size={18} />
          <span className="new-receipt-name">{file.name}</span>
          <button type="button" onClick={() => onChange(receipts.filter((one) => one !== file))}>
            <Icon name="close" size={16} />
            <span className="unseen">{t`Leave out ${file.name}`}</span>
          </button>
        </span>
      ))}
      <FilePicker
        className="text-button"
        isBusy={isSending}
        busyWords={t`Sending the receipt…`}
        isMultiple
        onPick={(picked) => onChange([...receipts, ...picked])}
      >
        {receipts.length === 0 ? t`Add its receipt` : t`Add another`}
      </FilePicker>
    </div>
  );
}
