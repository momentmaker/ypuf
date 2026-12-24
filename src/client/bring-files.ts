import type { FilesToCome } from '../shared/records.ts';
import { ApiError, comingFile, op } from './api.ts';
import type { OpenBackup } from './backup-file.ts';

const AT_ONCE = 3;
/** About one file. The others may still make it. */
const ONLY_THIS_FILE = ['not_found', 'invalid_input'];

type Backup = Pick<OpenBackup, 'find'>;

/** Goes on until every file has had its turn, even if the person opens another page. Returns how many weren't there. */
export async function bringFiles(backup: Backup | null, onProgress: (left: number) => void): Promise<number> {
  const { files, hasBucket } = await op<FilesToCome>('list_files_to_come');
  const waiting = [...files];
  let left = files.length;
  let missing = 0;

  async function bring({ id, path, isInBucket }: FilesToCome['files'][number]): Promise<void> {
    const open = backup?.find(path);
    if (open) await comingFile.send(id, await open());
    else if (isInBucket && hasBucket) await comingFile.fetch(id);
    else missing += 1;
  }

  async function takeTurns(): Promise<void> {
    for (let file = waiting.shift(); file; file = waiting.shift()) {
      try {
        await bring(file);
      } catch (error) {
        if (!isAboutOneFile(error)) {
          waiting.length = 0;
          throw error;
        }
        missing += 1;
      }
      left -= 1;
      onProgress(left);
    }
  }

  onProgress(left);
  await Promise.all(Array.from({ length: AT_ONCE }, takeTurns));
  return missing;
}

const isAboutOneFile = (error: unknown) => error instanceof ApiError && ONLY_THIS_FILE.includes(error.code);
