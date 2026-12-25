import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { refresh, useAction } from '../data.ts';
import { outbox } from '../device-outbox.ts';
import { type Me, meIn } from '../me.ts';
import { Problem } from './Field.tsx';
import { FilePicker } from './FilePicker.tsx';

/** Takes a photo now and files it later. New receipts go to the mailbox. */
export function AddReceipt({ className }: { className: string }) {
  const navigate = useNavigate();
  return <TakeReceipts me={meIn(useAccount())} className={className} onTaken={() => navigate('/mailbox')} />;
}

interface TakeReceiptsProps {
  me: Me;
  className: string;
  onTaken?: () => void;
  /** There is nobody to send them to right now. True while someone is taking one, so that nothing gets in the way. */
  whenNoSignal?: (isTaking: boolean) => void;
}

/** Keeps each receipt on this device first, so that no signal or a closed app can't lose it. */
export function TakeReceipts({ me, className, onTaken, whenNoSignal }: TakeReceiptsProps) {
  const { userId, clusters } = me;
  const dialog = useRef<HTMLDialogElement>(null);
  const [taken, setTaken] = useState<File[]>([]);
  const send = useAction(
    async (files: File[], clusterId: string) => {
      await outbox.keep({ userId, clusterId }, files);
      if (!whenNoSignal) await outbox.sendAll(userId);
    },
    whenNoSignal ? async () => {} : refresh,
  );
  const finish = useCallback(() => whenNoSignal?.(false), [whenNoSignal]);

  async function sendTo(clusterId: string, files: File[]) {
    if (await send.run(files, clusterId)) {
      dialog.current?.close();
      finish();
      onTaken?.();
    } else {
      dialog.current?.showModal();
    }
  }

  function pick(files: File[]) {
    setTaken(files);
    const [only] = clusters;
    if (clusters.length === 1 && only) void sendTo(only.id, files);
    else dialog.current?.showModal();
  }

  return (
    <>
      <FilePicker
        className={className}
        isBusy={send.isBusy}
        isMultiple
        onPick={pick}
        onOpen={() => whenNoSignal?.(true)}
        onCancel={finish}
      >{t`Add receipt`}</FilePicker>
      <dialog ref={dialog} className="dialog" aria-label={t`Add receipt`} onClose={finish}>
        {send.error ? (
          <Problem error={send.error} />
        ) : (
          <p>{t`Which properties is this for? You can choose the house when you file it.`}</p>
        )}
        <div className="choices">
          {clusters.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              className="button"
              disabled={send.isBusy}
              onClick={() => sendTo(id, taken)}
            >
              {clusters.length === 1 ? t`Try again` : name}
            </button>
          ))}
          <button
            type="button"
            className="text-button"
            onClick={() => dialog.current?.close()}
          >{t`Cancel`}</button>
        </div>
      </dialog>
    </>
  );
}
