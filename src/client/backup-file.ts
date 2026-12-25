import { t } from '../shared/translate.ts';
import { ApiError } from './api.ts';

const DATA_FILE = 'everything.json';
const FORMAT = 'ypuf-export';
const VERSION = 1;

const END_OF_ZIP = 0x06054b50;
const END_SIZE = 22;
const MOST_COMMENT = 0xffff;
const IN_ZIP64 = 0xffffffff;
const LISTED_FILE = 0x02014b50;
const LISTED_SIZE = 46;
const LOCAL_SIZE = 30;
const STORED = 0;
const DEFLATED = 8;
const TOO_BIG = 'too_big';
/** What ypuf calls its ZIPs. */
const IS_BACKUP = /^(ypuf-export-|\d{4}-\d\d-\d\d).*\.zip$/i;

export interface BackupCluster {
  id: string;
  name: string;
  memberships?: unknown[];
}

export interface OpenBackup {
  madeAt: string;
  accountId: string;
  /** Where a weekly backup is in the owner's bucket. */
  folder: string | null;
  clusters: BackupCluster[];
  /** Null when the file isn't in what the person chose. */
  find: (path: string) => Open | null;
}

/** A file somebody chose, or one in a folder they chose. */
export interface ChosenFile {
  path: string;
  blob: Blob;
}

type Open = () => Promise<Blob>;

interface Entry {
  path: string;
  open: Open;
}

const problem = (message: string) => new ApiError('invalid_input', message);
const notABackup = () =>
  problem(
    t`That isn’t a ypuf backup. Choose the ZIP you downloaded, or the newest one in your bucket’s Records folder.`,
  );

async function viewOf(blob: Blob): Promise<DataView> {
  return new DataView(await blob.arrayBuffer());
}

/** The list at the end of a ZIP says where each file is, so that a big one never has to fit in memory. */
async function readZip(zip: Blob): Promise<Entry[]> {
  const tail = await viewOf(zip.slice(-END_SIZE - MOST_COMMENT));
  let end = tail.byteLength - END_SIZE;
  while (end >= 0 && tail.getUint32(end, true) !== END_OF_ZIP) end -= 1;
  if (end < 0) throw notABackup();
  const [size, start] = [tail.getUint32(end + 12, true), tail.getUint32(end + 16, true)];
  if (start === IN_ZIP64) {
    throw new ApiError(TOO_BIG, t`That ZIP is too big to look into. Unpack it, then choose the folder.`);
  }
  const list = await viewOf(zip.slice(start, start + size));
  const entries: Entry[] = [];
  let at = 0;
  while (at + LISTED_SIZE <= list.byteLength && list.getUint32(at, true) === LISTED_FILE) {
    const nameLength = list.getUint16(at + 28, true);
    const name = new Uint8Array(list.buffer, at + LISTED_SIZE, nameLength);
    const method = list.getUint16(at + 10, true);
    const packedSize = list.getUint32(at + 20, true);
    const offset = list.getUint32(at + 42, true);
    entries.push({
      path: new TextDecoder().decode(name),
      open: () => unpack(zip, { method, packedSize, offset }),
    });
    at += LISTED_SIZE + nameLength + list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
  }
  return entries;
}

async function unpack(
  zip: Blob,
  { method, packedSize, offset }: { method: number; packedSize: number; offset: number },
): Promise<Blob> {
  const head = await viewOf(zip.slice(offset, offset + LOCAL_SIZE));
  const start = offset + LOCAL_SIZE + head.getUint16(26, true) + head.getUint16(28, true);
  const packed = zip.slice(start, start + packedSize);
  if (method === STORED) return packed;
  if (method !== DEFLATED) throw notABackup();
  return new Response(packed.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
}

const nameOf = (path: string) => path.split('/').at(-1) ?? '';

/** Some computers write an accented letter as two characters. */
const plain = (path: string) => path.normalize('NFC');

function finder(entries: Entry[]): OpenBackup['find'] {
  const real = entries.filter(({ path }) => !path.startsWith('__MACOSX/'));
  const byName = Map.groupBy(real, ({ path }) => plain(nameOf(path)));
  return (path) => {
    const wanted = plain(path);
    const found = byName
      .get(nameOf(wanted))
      ?.find((entry) => plain(entry.path) === wanted || plain(entry.path).endsWith(`/${wanted}`));
    return found?.open ?? null;
  };
}

/** The data file, loose or in the newest ZIP. The files are in that ZIP, or next to it. */
async function findData(loose: Entry[]): Promise<{ data: Open; entries: Entry[] }> {
  const unpacked = finder(loose)(DATA_FILE);
  if (unpacked) return { data: unpacked, entries: loose };
  const zips = loose
    .filter(({ path }) => path.toLowerCase().endsWith('.zip'))
    .sort((a, b) => nameOf(b.path).localeCompare(nameOf(a.path)));
  let reason = notABackup();
  for (const zip of zips) {
    try {
      const entries = await readZip(await zip.open());
      const data = finder(entries)(DATA_FILE);
      if (data) return { data, entries: [...entries, ...loose] };
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      // A folder can have other ZIPs in it. But an older backup must not take the place of a newer one.
      if (error.code === TOO_BIG && IS_BACKUP.test(nameOf(zip.path))) throw error;
      if (error.code === TOO_BIG) reason = error;
    }
  }
  throw reason;
}

interface Everything {
  format: string;
  version: number;
  exportedAt: string;
  folder?: string | null;
  account: { id: string };
  clusters: BackupCluster[];
}

/** Opens the ZIP, or the folder, that somebody chose. Nothing leaves their device yet. */
export async function openBackup(chosen: ChosenFile[]): Promise<OpenBackup> {
  const { data, entries } = await findData(
    chosen.map(({ path, blob }) => ({ path, open: async () => blob })),
  );
  const everything = await readEverything(await data());
  const { exportedAt, account, folder = null, clusters } = everything;
  return { madeAt: exportedAt, accountId: account.id, folder, clusters, find: finder(entries) };
}

async function readEverything(data: Blob): Promise<Everything> {
  const everything = await data
    .text()
    .then(JSON.parse)
    .catch(() => null);
  if (everything?.format !== FORMAT) throw notABackup();
  if (everything.version !== VERSION) {
    throw problem(t`This backup is from a newer version of ypuf than this one.`);
  }
  return everything;
}
