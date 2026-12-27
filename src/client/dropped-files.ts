const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'];
/** Many computers don't know what an iPhone's photo is, and then only the name says. */
const ENDINGS = /\.(jpe?g|png|webp|hei[cf]|pdf)$/i;
/** Every computer puts files of its own into folders. */
const HIDDEN = /^(\..*|thumbs\.db|desktop\.ini)$/i;

/** What a browser hands out for each thing that was dropped. */
interface Entry {
  isFile: boolean;
  name: string;
}

interface FileEntry extends Entry {
  file: (done: (file: File) => void, failed: (error: unknown) => void) => void;
}

interface FolderEntry extends Entry {
  createReader: () => {
    readEntries: (done: (entries: Entry[]) => void, failed: (error: unknown) => void) => void;
  };
}

const fileOf = (entry: FileEntry): Promise<File> =>
  new Promise((resolve, reject) => entry.file(resolve, reject));

async function entriesIn(folder: FolderEntry): Promise<Entry[]> {
  const reader = folder.createReader();
  const all: Entry[] = [];
  while (true) {
    const part = await new Promise<Entry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (part.length === 0) return all;
    all.push(...part);
  }
}

/** Every file, also the ones in folders. */
export async function filesIn(entries: readonly Entry[]): Promise<File[]> {
  const files: File[] = [];
  for (const entry of entries) {
    if (HIDDEN.test(entry.name)) continue;
    if (entry.isFile) files.push(await fileOf(entry as FileEntry));
    else files.push(...(await filesIn(await entriesIn(entry as FolderEntry))));
  }
  return files;
}

/** What a bank lets people download. */
export const isStatement = ({ type, name }: Pick<File, 'type' | 'name'>): boolean =>
  type === 'text/csv' || /\.csv$/i.test(name);

/** ypuf keeps photos and PDFs. A bank's file only gets read, and only when it comes alone. */
export function sortOut(
  files: readonly File[],
  { takesStatements = false } = {},
): { wanted: File[]; others: File[] } {
  const isKept = ({ type, name }: File) => TYPES.includes(type) || ENDINGS.test(name);
  // Each kind goes to a page of its own, so a mix would need two.
  const isWanted = takesStatements && !files.some(isKept) ? isStatement : isKept;
  return { wanted: files.filter(isWanted), others: files.filter((file) => !isWanted(file)) };
}
