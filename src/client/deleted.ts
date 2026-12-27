import type { FileRecord } from '../shared/records.ts';
import { say, t } from '../shared/translate.ts';
import { op } from './api.ts';
import { forgetAbout, noteDone } from './just-done.ts';
import { forEachOf } from './many.ts';

type Deletable = Pick<FileRecord, 'id' | 'clusterId' | 'name'>;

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
      const ids = gone.map(({ id }) => id);
      const isGone = gone.length === 1 ? t`${first.name} is deleted.` : t`${gone.length} files are deleted.`;
      noteDone({
        words: [isGone, ...[...warnings].map(say)].join(' '),
        undo: () => putBack(first.clusterId, ids),
        ids,
      });
    },
  );
}

export const putBack = async (clusterId: string, fileIds: readonly string[]): Promise<void> => {
  await op('put_back_files', { clusterId, fileIds });
  forgetAbout(fileIds);
};
