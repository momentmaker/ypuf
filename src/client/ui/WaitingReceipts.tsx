import { useEffect, useState } from 'react';
import { plural, t } from '../../shared/translate.ts';
import { useAccount } from '../account.tsx';
import { refresh, useAction } from '../data.ts';
import { outbox } from '../device-outbox.ts';
import type { WaitingReceipt } from '../outbox.ts';
import { tx } from '../rich.tsx';
import { Confirm } from './Confirm.tsx';
import { Problem } from './Field.tsx';
import { Icon } from './Icon.tsx';
import { Section } from './Section.tsx';

export function useWaitingReceipts(userId: string): WaitingReceipt[] {
  const [waiting, setWaiting] = useState<WaitingReceipt[]>([]);
  useEffect(() => {
    let hasLeft = false;
    const look = () =>
      outbox.waitingFor(userId).then((receipts) => {
        if (!hasLeft) setWaiting(receipts);
      }, console.error);
    void look();
    const stop = outbox.subscribe(() => void look());
    return () => {
      hasLeft = true;
      stop();
    };
  }, [userId]);
  return waiting;
}

/** Sends what waited on this device: when ypuf opens, when it's looked at again, and when the signal comes back. */
export function SendWaitingReceipts() {
  const { id: userId } = useAccount().user;
  useEffect(() => {
    const send = async () => {
      if (document.visibilityState === 'hidden' || (await outbox.waitingFor(userId)).length === 0) return;
      await outbox.sendAll(userId);
      await refresh();
    };
    const trySending = () => void send().catch(console.error);
    trySending();
    window.addEventListener('online', trySending);
    document.addEventListener('visibilitychange', trySending);
    return () => {
      window.removeEventListener('online', trySending);
      document.removeEventListener('visibilitychange', trySending);
    };
  }, [userId]);
  return null;
}

/** What is only on this device so far. Shows nothing when everything went up. */
export function WaitingReceipts({ userId }: { userId: string }) {
  const waiting = useWaitingReceipts(userId);
  const send = useAction(() => outbox.tryAgain(userId));
  if (waiting.length === 0) return null;
  return (
    <Section
      title={t`Only on this device so far`}
      action={
        <button type="button" className="text-button" disabled={send.isBusy} onClick={() => send.run()}>
          {send.isBusy ? t`Sending…` : t`Send now`}
        </button>
      }
    >
      <p>{tx`${plural(waiting.length, 'receipt')} to send. ypuf does it by itself once there’s a signal.`}</p>
      <ul className="rows after">
        {waiting.map((receipt) => (
          <li key={receipt.id} className="row">
            <Picture receipt={receipt} />
            <span className="grow">
              <span className="name">{receipt.name}</span>
              <span className={receipt.problem ? 'late' : 'soft'}>
                {receipt.problem ??
                  (receipt.isOnlyInMemory
                    ? t`This device is full, so keep ypuf open until it’s sent`
                    : t`Waiting for a signal`)}
              </span>
            </span>
            <Confirm
              label={t`Throw it away`}
              isQuiet
              question={t`Throw this receipt away?`}
              yes={t`Throw it away`}
              onYes={() => outbox.drop(receipt.id)}
            >{t`It’s only on this device, so it will be gone for good.`}</Confirm>
          </li>
        ))}
      </ul>
      <Problem error={send.error} />
    </Section>
  );
}

function Picture({ receipt: { file } }: { receipt: WaitingReceipt }) {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    if (!file.type.startsWith('image/')) return;
    const made = URL.createObjectURL(file);
    setAddress(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  if (address === null) {
    return (
      <span className="thumb">
        <Icon name="receipt" size={28} />
      </span>
    );
  }
  return <img className="thumb" src={address} alt="" />;
}
