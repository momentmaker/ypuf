import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { ApiError } from '../api.ts';
import { refresh, useAction } from '../data.ts';
import { outbox } from '../device-outbox.ts';
import { aFewAtATime } from '../many.ts';
import { type Me, meIn } from '../me.ts';
import type { Owner } from '../outbox.ts';
import { lighter } from '../photos.ts';
import { DropFiles } from './DropFiles.tsx';
import { Problem } from './Field.tsx';
import { FilePicker } from './FilePicker.tsx';

interface AddReceiptProps {
  className: string;
  /** Also takes what somebody drags onto the page. Only once on each page. */
  canDrop?: boolean;
}

/** Takes a photo now and files it later. New receipts go to the mailbox. */
export function AddReceipt({ className, canDrop = false }: AddReceiptProps) {
  const navigate = useNavigate();
  return (
    <TakeReceipts
      me={meIn(useAccount())}
      className={className}
      canDrop={canDrop}
      onTaken={() => navigate('/mailbox')}
    />
  );
}

interface TakeReceiptsProps extends AddReceiptProps {
  me: Me;
  onTaken?: () => void;
  /** There is nobody to send them to right now. True while someone is taking one, so that nothing gets in the way. */
  whenNoSignal?: (isTaking: boolean) => void;
}

/** Never fails, because a photo that can't be made lighter stays as it is. */
const lightened = async (picked: File[]): Promise<File[]> =>
  (await aFewAtATime(picked, lighter)).flatMap((one, i) =>
    one.status === 'fulfilled' ? [one.value] : (picked[i] ?? []),
  );

async function keepUntilLater(owner: Owner, files: File[]): Promise<void> {
  try {
    await outbox.keep(owner, files, { mustLast: true });
  } catch (error) {
    console.error(error);
    throw new ApiError(
      'limit_reached',
      t`This device couldn’t keep it. Take the photo with your camera app, and add it once there’s a signal.`,
    );
  }
}

/** Keeps each receipt on this device first, so that no signal or a closed app can't lose it. */
export function TakeReceipts({ me, className, canDrop, onTaken, whenNoSignal }: TakeReceiptsProps) {
  const { userId, clusters } = me;
  const dialog = useRef<HTMLDialogElement>(null);
  const [taken, setTaken] = useState<File[]>([]);
  const send = useAction(
    async (picked: File[], clusterId: string) => {
      const files = await lightened(picked);
      if (whenNoSignal) return keepUntilLater({ userId, clusterId }, files);
      await outbox.keep({ userId, clusterId }, files);
      // Once it's kept, taking it again would add it twice. The mailbox says what still waits.
      await outbox.sendAll(userId).catch(console.error);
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
      {canDrop && <DropFiles where={t`your mailbox`} isBusy={send.isBusy} onDrop={pick} />}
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
