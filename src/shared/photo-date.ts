import { MS_PER_DAY } from './dates.ts';

const START = [0xff, 0xd8];
const EXIF = 0xe1;
/** Where a camera or an app writes about a photo: Exif and XMP in the first, captions in the second. */
const EXTRAS = [EXIF, 0xed];
const PICTURE_ITSELF = 0xda;
const EXIF_NAME = 'Exif\0\0';

const TAG = { exif: 0x8769, takenAt: 0x9003 };
const TYPE = { text: 2, whole: 4 };
const ENTRY_BYTES = 12;
/** Such as "2019:03:02 14:05:09", with a zero at the end. */
const TAKEN_AT_BYTES = 20;
const TAKEN_AT = /^(\d{4}):(\d{2}):(\d{2}) \d{2}:\d{2}:\d{2}$/;
/** Before this, a camera's clock wasn't set. */
const FIRST_YEAR = 1990;

interface Segment {
  marker: number;
  body: Uint8Array;
}

/** The parts of a JPEG before the picture itself. Stops at the first one that makes no sense. */
function segmentsOf(bytes: Uint8Array): Segment[] {
  const segments: Segment[] = [];
  if (START.some((byte, i) => bytes[i] !== byte)) return segments;
  let at = START.length;
  while (bytes[at] === 0xff && at + 4 <= bytes.length) {
    const marker = bytes[at + 1] ?? PICTURE_ITSELF;
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    const end = at + 2 + length;
    if (marker === PICTURE_ITSELF || length < 2 || end > bytes.length) break;
    segments.push({ marker, body: bytes.subarray(at + 4, end) });
    at = end;
  }
  return segments;
}

/** Whether a photo says more than what it shows, such as where it was taken. */
export const hasExtras = (bytes: Uint8Array): boolean =>
  segmentsOf(bytes).some(({ marker }) => EXTRAS.includes(marker));

const textIn = (view: DataView, at: number, length: number): string =>
  Array.from({ length }, (_, i) => String.fromCharCode(view.getUint8(at + i))).join('');

/** Where the value of a tag is written, in one of Exif's lists. */
function findTag(view: DataView, list: number, tag: number, isLittle: boolean): number | null {
  const count = view.getUint16(list, isLittle);
  for (let i = 0; i < count; i += 1) {
    const entry = list + 2 + i * ENTRY_BYTES;
    if (view.getUint16(entry, isLittle) === tag) return entry + 8;
  }
  return null;
}

function takenAtIn(body: Uint8Array): string | null {
  const view = new DataView(body.buffer, body.byteOffset + EXIF_NAME.length, body.length - EXIF_NAME.length);
  const isLittle = view.getUint8(0) === 0x49;
  const more = findTag(view, view.getUint32(4, isLittle), TAG.exif, isLittle);
  const value = more && findTag(view, view.getUint32(more, isLittle), TAG.takenAt, isLittle);
  const words = value ? textIn(view, view.getUint32(value, isLittle), TAKEN_AT_BYTES - 1) : '';
  return TAKEN_AT.test(words) ? words : null;
}

/** What the camera's clock said, such as "2019:03:02 14:05:09". There is no time zone in it. Null for anything else. */
export function readTakenAt(bytes: Uint8Array): string | null {
  const isExif = ({ marker, body }: Segment) =>
    marker === EXIF && EXIF_NAME === String.fromCharCode(...body.subarray(0, EXIF_NAME.length));
  const exif = segmentsOf(bytes).find(isExif);
  if (!exif) return null;
  try {
    return takenAtIn(exif.body);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

/** Null when the photo doesn't say, or when the clock of the camera was wrong for sure. */
export function takenOn(bytes: Uint8Array, now: Date): string | null {
  const [, year, month, day] = TAKEN_AT.exec(readTakenAt(bytes) ?? '') ?? [];
  if (Number(year ?? 0) < FIRST_YEAR) return null;
  const date = `${year}-${month}-${day}`;
  const start = new Date(`${date}T00:00:00Z`);
  const isReal = !Number.isNaN(start.getTime()) && start.toISOString().startsWith(date);
  return isReal && start.getTime() <= now.getTime() + MS_PER_DAY ? date : null;
}

/** Writes into a photo when it was taken, and nothing else. */
export function withTakenAt(jpeg: Uint8Array, takenAt: string): Uint8Array<ArrayBuffer> {
  const lists = { first: 8, exif: 26, value: 44 };
  const segment = new Uint8Array(4 + EXIF_NAME.length + lists.value + TAKEN_AT_BYTES);
  const view = new DataView(segment.buffer);
  view.setUint16(0, 0xff00 | EXIF);
  view.setUint16(2, segment.length - 2);
  const write = (at: number, words: string) => segment.set(new TextEncoder().encode(words), at);
  write(4, EXIF_NAME);
  const tiff = 4 + EXIF_NAME.length;
  write(tiff, 'MM\0*');
  view.setUint32(tiff + 4, lists.first);
  const list = (at: number, tag: number, type: number, count: number, value: number) => {
    view.setUint16(tiff + at, 1);
    view.setUint16(tiff + at + 2, tag);
    view.setUint16(tiff + at + 4, type);
    view.setUint32(tiff + at + 6, count);
    view.setUint32(tiff + at + 10, value);
  };
  list(lists.first, TAG.exif, TYPE.whole, 1, lists.exif);
  list(lists.exif, TAG.takenAt, TYPE.text, TAKEN_AT_BYTES, lists.value);
  write(tiff + lists.value, takenAt.slice(0, TAKEN_AT_BYTES - 1));
  const whole = new Uint8Array(jpeg.length + segment.length);
  whole.set(jpeg.subarray(0, START.length));
  whole.set(segment, START.length);
  whole.set(jpeg.subarray(START.length), START.length + segment.length);
  return whole;
}
