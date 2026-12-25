import { useSyncExternalStore } from 'react';
import type { FileRecord } from '../shared/records.ts';
import { t } from '../shared/translate.ts';
import { op } from './api.ts';
import { aFewAtATime } from './many.ts';

type Deletable = Pick<FileRecord, 'id' | 'clusterId' | 'name'>;

export interface JustDeleted {
  clusterId: string;
  fileIds: string[];
  words: string;
}

const MS_TO_CHANGE_YOUR_MIND = 12_000;

let last: JustDeleted | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: JustDeleted | null): void {
  clearTimeout(timer);
  last = next;
  if (next) timer = setTimeout(() => set(null), MS_TO_CHANGE_YOUR_MIND);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** What was deleted a moment ago, on whichever page. */
export const useJustDeleted = (): JustDeleted | null => useSyncExternalStore(subscribe, () => last);

export const forgetJustDeleted = (): void => set(null);

/** They can be put back for a while, so nobody has to say yes first. */
export async function deleteFiles(files: readonly Deletable[]): Promise<void> {
  const outcomes = await aFewAtATime(files, ({ id }) => op('delete_file', { fileId: id }));
  const gone = files.filter((_, i) => outcomes[i]?.status === 'fulfilled');
  const [first] = gone;
  if (first) {
    set({
      clusterId: first.clusterId,
      fileIds: gone.map(({ id }) => id),
      words: gone.length === 1 ? t`${first.name} is deleted.` : t`${gone.length} files are deleted.`,
    });
  }
  const failure = outcomes.find((one) => one.status === 'rejected');
  if (failure) throw failure.reason;
}

export const putBack = async (clusterId: string, fileIds: readonly string[]): Promise<void> => {
  await op('put_back_files', { clusterId, fileIds });
  if (last?.fileIds.some((id) => fileIds.includes(id))) set(null);
};
