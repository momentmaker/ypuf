import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useWritableClusters } from '../account.tsx';
import { upload } from '../api.ts';
import { useAction } from '../data.ts';
import { Problem } from './Field.tsx';
import { FilePicker } from './FilePicker.tsx';

/** Takes a photo now and files it later. New receipts go to the mailbox. */
export function AddReceipt({ className }: { className: string }) {
  const clusters = useWritableClusters();
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const [waiting, setWaiting] = useState<File[]>([]);
  const send = useAction(async (files: File[], clusterId: string) => {
    for (const file of files) await upload(file, { clusterId, kind: 'receipt' });
  });

  async function sendTo(clusterId: string, files: File[]) {
    if (await send.run(files, clusterId)) {
      dialog.current?.close();
      navigate('/mailbox');
    } else {
      dialog.current?.showModal();
    }
  }

  function pick(files: File[]) {
    setWaiting(files);
    const [only] = clusters;
    if (clusters.length === 1 && only) void sendTo(only.id, files);
    else dialog.current?.showModal();
  }

  return (
    <>
      <FilePicker className={className} isBusy={send.isBusy} isMultiple onPick={pick}>
        Add receipt
      </FilePicker>
      <dialog ref={dialog} className="dialog" aria-label="Add receipt">
        {send.error ? (
          <Problem error={send.error} />
        ) : (
          <p>Which properties is this for? You can choose the house when you file it.</p>
        )}
        <div className="choices">
          {clusters.map((cluster) => (
            <button
              key={cluster.id}
              type="button"
              className="button"
              disabled={send.isBusy}
              onClick={() => sendTo(cluster.id, waiting)}
            >
              {clusters.length === 1 ? 'Try again' : cluster.name}
            </button>
          ))}
          <button type="button" className="text-button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </div>
      </dialog>
    </>
  );
}
