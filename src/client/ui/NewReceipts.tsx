import { t } from '../../shared/translate.ts';
import { CameraOrFile } from './CameraOrFile.tsx';
import { Icon } from './Icon.tsx';
import './new-receipts.css';

export interface NewReceiptsProps {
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
      <CameraOrFile
        className="text-button"
        camera={t`Snap a receipt`}
        saved={t`A saved receipt`}
        isBusy={isSending}
        busyWords={t`Sending the receipt…`}
        isMultiple
        onPick={(picked) => onChange([...receipts, ...picked])}
      >
        {receipts.length === 0 ? t`Add its receipt` : t`Add another`}
      </CameraOrFile>
    </div>
  );
}
