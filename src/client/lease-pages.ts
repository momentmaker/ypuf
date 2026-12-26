import { MOST_LEASE_BYTES, MOST_LEASE_PAGES } from '../shared/lease-reading.ts';
import { t } from '../shared/translate.ts';
import { ApiError } from './api.ts';
import { openPdfFrom } from './pdf-viewer.ts';
import { pictureOf } from './photos.ts';

export interface LeasePages {
  /** A JPEG of each, in order. */
  pages: Blob[];
  /** How many at the end nobody looks at. */
  leftOut: number;
}

/** Sharp enough for small print, and a third of what a photo has. */
const LONGEST_SIDE = 1600;

/** All of them have to fit into one request, with a little around them. */
const mostBytesFor = (pages: number): number =>
  Math.floor((MOST_LEASE_BYTES * 0.95) / Math.min(pages, MOST_LEASE_PAGES));

const isPdf = ({ type, name }: File): boolean => type === 'application/pdf' || /\.pdf$/i.test(name);

/**
 * Pictures of the pages of one PDF, or of photos. A PDF can be locked, have words typed into it, or be a huge scan. This
 * browser shows it either way, so a picture has what a person sees.
 */
export async function pagesOf(files: readonly File[]): Promise<LeasePages> {
  const [first, ...others] = files;
  if (!first) return { pages: [], leftOut: 0 };
  if (files.some(isPdf)) {
    if (others.length > 0) {
      throw new ApiError('invalid_input', t`Add one PDF, or photos of the pages.`);
    }
    return pagesOfPdf(first);
  }
  const pages: Blob[] = [];
  // One after the other, because a phone has little memory.
  for (const photo of files.slice(0, MOST_LEASE_PAGES)) {
    pages.push(
      await pictureOf(photo, LONGEST_SIDE, mostBytesFor(files.length)).catch(() => {
        throw new ApiError(
          'invalid_input',
          t`This browser can’t open ${photo.name}. Save it as a JPEG, and add that.`,
        );
      }),
    );
  }
  return { pages, leftOut: Math.max(0, files.length - MOST_LEASE_PAGES) };
}

async function pagesOfPdf(file: File): Promise<LeasePages> {
  const pdf = await openPdfFrom(new Uint8Array(await file.arrayBuffer()));
  try {
    const pages: Blob[] = [];
    const mostBytes = mostBytesFor(pdf.pages.length);
    for (const page of pdf.pages.slice(0, MOST_LEASE_PAGES)) {
      pages.push(await page.toJpeg(LONGEST_SIDE, mostBytes));
    }
    return { pages, leftOut: Math.max(0, pdf.pages.length - MOST_LEASE_PAGES) };
  } finally {
    pdf.close();
  }
}
