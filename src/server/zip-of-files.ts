import { downloadZip } from 'client-zip';
import { MOST_IN_ZIP } from '../shared/records.ts';
import type { AccountContext } from './context.ts';
import { AppError } from './errors.ts';
import { execute } from './execute.ts';
import { safeName, uniqueNames } from './export.ts';
import { type ContentType, FILE_TYPES, FileContent } from './files.ts';

const ENDING = /\.(jpe?g|png|webp|hei[cf]|pdf)$/i;

/** Null when it's gone, or was never theirs. */
async function read(ctx: AccountContext, fileId: string): Promise<FileContent | null> {
  try {
    const content = await execute(ctx, 'read_file', { fileId });
    return content instanceof FileContent ? content : null;
  } catch (error) {
    if (error instanceof AppError) return null;
    throw error;
  }
}

/** The files that somebody picked, exactly as ypuf has them. */
export async function downloadFiles(ctx: AccountContext, fileIds: string[]): Promise<Response> {
  if (fileIds.length > MOST_IN_ZIP) {
    throw new AppError('invalid_input', `Up to ${MOST_IN_ZIP} files can be downloaded at a time.`);
  }
  const [firstId = '', ...others] = fileIds;
  const first = await execute(ctx, 'read_file', { fileId: firstId });
  const nameFor = uniqueNames();

  async function* contents() {
    // One after the other, because a Worker can only have a few files open at once.
    for (const id of [null, ...others]) {
      const found = id === null ? first : await read(ctx, id);
      if (!(found instanceof FileContent)) continue;
      const { file, body } = found;
      const extension = `.${FILE_TYPES[file.contentType as ContentType]}`;
      yield {
        name: nameFor(safeName(file.name.replace(ENDING, '')), extension),
        input: body.body,
        size: body.size,
      };
    }
  }

  return new Response(downloadZip(contents()).body, {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': 'attachment; filename="ypuf files.zip"',
    },
  });
}
