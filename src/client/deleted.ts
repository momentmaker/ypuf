import { useSyncExternalStore } from 'react';
import type { FileRecord } from '../shared/records.ts';
import { say, t } from '../shared/translate.ts';
import { op } from './api.ts';
import { forEachOf } from './many.ts';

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
export function deleteFiles(files: readonly Deletable[]): Promise<void> {
  const warnings = new Set<string>();
  return forEachOf(
    files,
    async ({ id }) => {
      const { warning } = await op<{ warning?: string }>('delete_file', { fileId: id });
      if (warning) warnings.add(warning);
    },
    (gone) => {
      const [first] = gone;
      if (!first) return;
      const isGone = gone.length === 1 ? t`${first.name} is deleted.` : t`${gone.length} files are deleted.`;
      set({
        clusterId: first.clusterId,
        fileIds: gone.map(({ id }) => id),
        words: [isGone, ...[...warnings].map(say)].join(' '),
      });
    },
  );
}

export const putBack = async (clusterId: string, fileIds: readonly string[]): Promise<void> => {
  await op('put_back_files', { clusterId, fileIds });
  if (last?.fileIds.some((id) => fileIds.includes(id))) set(null);
};
