import { readTakenAt, withTakenAt } from '../shared/photo-date.ts';
import { isTooHeavy, jpegName, LONGEST_SIDE } from './photo-weight.ts';

const QUALITY = 0.85;
/** What every browser can draw. */
const DRAWN = ['image/jpeg', 'image/png', 'image/webp'];

async function open(file: Blob): Promise<HTMLImageElement> {
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = address;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(address);
  }
}

const encode = (canvas: HTMLCanvasElement, quality: number): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('This photo cannot be saved'))),
      'image/jpeg',
      quality,
    );
  });

/** Still easy to read, for a page that is too big otherwise, such as a grainy scan. */
const LOWER_QUALITIES = [0.6, 0.4];

/** Goes down in quality only as far as it has to. */
export async function jpegOf(canvas: HTMLCanvasElement, mostBytes = Number.POSITIVE_INFINITY): Promise<Blob> {
  let picture = await encode(canvas, QUALITY);
  for (const quality of LOWER_QUALITIES) {
    if (picture.size <= mostBytes) break;
    picture = await encode(canvas, quality);
  }
  return picture;
}

function draw(image: HTMLImageElement, longest: number, mostBytes?: number): Promise<Blob> {
  const { naturalWidth: width, naturalHeight: height } = image;
  const scale = Math.min(1, longest / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot draw');
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return jpegOf(canvas, mostBytes);
}

/** A copy with nothing in it but the picture. Rejects when this browser can't show the photo. */
export const pictureOf = async (file: Blob, longest: number, mostBytes: number): Promise<Blob> =>
  draw(await open(file), longest, mostBytes);

async function redraw(image: HTMLImageElement, original: Uint8Array): Promise<Blob> {
  const drawn = await draw(image, LONGEST_SIDE);
  const takenAt = readTakenAt(original);
  if (takenAt === null) return drawn;
  const dated = withTakenAt(new Uint8Array(await drawn.arrayBuffer()), takenAt);
  return new Blob([dated], { type: 'image/jpeg' });
}

const bytesOf = async (file: Blob) => new Uint8Array(await file.arrayBuffer());

/**
 * Redraws a photo at a size that sends quickly from a phone. The copy keeps when it was taken, and leaves out
 * everything else that the camera wrote into the file, such as where.
 */
export const shrinkPhoto = async (file: File): Promise<Blob> => redraw(await open(file), await bytesOf(file));

/** The same photo, small enough to send. Anything else, and a photo that this browser can't draw, stays as it is. */
export async function lighter(file: File): Promise<File> {
  if (!DRAWN.includes(file.type)) return file;
  try {
    const [image, bytes] = await Promise.all([open(file), bytesOf(file)]);
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    if (!isTooHeavy({ type: file.type, size: file.size, longest, bytes })) return file;
    const drawn = await redraw(image, bytes);
    // A picture of a screen can be smaller as it is, and it says nothing about a place.
    if (file.type !== 'image/jpeg' && drawn.size >= file.size) return file;
    return new File([drawn], jpegName(file.name), { type: 'image/jpeg', lastModified: file.lastModified });
  } catch (error) {
    console.warn('A photo is sent as it is', error);
    return file;
  }
}
