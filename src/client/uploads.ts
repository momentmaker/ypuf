import { useRef, useState } from 'react';
import type { FileKind, FileRecord } from '../shared/records.ts';
import { t } from '../shared/translate.ts';
import { askForUpload, sendTo, type UploadOptions } from './api.ts';
import { type Action, refresh, useAction } from './data.ts';
import { sendAll } from './many.ts';
import { lighter } from './photos.ts';

export async function upload(file: File, options: UploadOptions): Promise<FileRecord> {
  const light = await lighter(file);
  const { uploadUrl } = await askForUpload(light, options);
  return sendTo(uploadUrl, light);
}

export const kindOf = (file: File): FileKind => (file.type === 'application/pdf' ? 'document' : 'photo');

export interface Uploads extends Action<[File[]]> {
  /** Such as "Uploading 3 of 20…", when there are several. */
  words: string | undefined;
}

/**
 * Sends the files somebody picked. `then` gets what was made of the ones that arrived, in the same order. Those don't
 * go again when somebody sends the same files once more.
 */
export function useUploads(
  about: (file: File) => UploadOptions,
  then: (added: FileRecord[]) => Promise<unknown> = async () => {},
): Uploads {
  const [count, setCount] = useState({ done: 0, all: 0 });
  const arrived = useRef(new WeakSet<File>());
  const send = async (file: File) => {
    const record = await upload(file, about(file));
    arrived.current.add(file);
    return record;
  };
  const action = useAction(async (picked: File[]) => {
    const files = picked.filter((file) => !arrived.current.has(file));
    const all = files.length;
    setCount({ done: 0, all });
    try {
      await sendAll(files, send, (done) => setCount({ done, all }), then);
    } catch (error) {
      // Some of them may have arrived.
      await refresh();
      throw error;
    }
  });
  const now = Math.min(count.done + 1, count.all);
  const words = action.isBusy && count.all > 1 ? t`Uploading ${now} of ${count.all}…` : undefined;
  return { ...action, words };
}
