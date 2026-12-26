import {
  bindPdf,
  drawPaper,
  type Exhibit,
  type ExhibitFile,
  picturesPdf,
  readyToBind,
} from '../shared/papers/bind.ts';
import type { PaperFonts } from '../shared/papers/font-paths.ts';
import type { PaperPhoto, PdfPaper } from '../shared/papers/paper.ts';
import { coverPaper, type ProofExhibit, type ProofSource } from '../shared/papers/proof.ts';
import type { Proof, ProofCase } from '../shared/proof.ts';
import { plural, t } from '../shared/translate.ts';
import { ApiError } from './api.ts';
import { aFewAtATime } from './many.ts';
import { openPdfFrom } from './pdf-viewer.ts';
import { pictureOf } from './photos.ts';
import { fileUrl } from './ui/FileThumb.tsx';

export interface MadeProof {
  bytes: Uint8Array;
  pages: number;
  /** By name, what couldn't be opened, so it isn't in there. */
  lost: string[];
  hasMarks: boolean;
}

/** Sharp enough to read the small print on a photo of a paper. */
const PAGE = { longest: 2000, mostBytes: 900_000 };
/** Two of them stand beside each other. */
const ROOM = { longest: 1000, mostBytes: 300_000 };

/** Null when it's gone. Anything else that fails can go better the next time. */
async function read(url: string): Promise<Blob | null> {
  const response = await fetch(url).catch(() => null);
  if (response?.ok) return response.blob();
  if (response?.status === 404) return null;
  throw new ApiError('unavailable', t`Some of the files didn’t load. Try again.`);
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

/** As a JPEG that stands upright. Null when it can't be opened. */
async function picture(url: string, { longest, mostBytes }: typeof PAGE): Promise<Uint8Array | null> {
  const photo = await read(url);
  const drawn = photo && (await pictureOf(photo, longest, mostBytes).catch(() => null));
  return drawn && bytesOf(drawn);
}

const printUrl = (id: string) => `${fileUrl(id)}/print`;

/** This browser may not know the photo's kind, such as an iPhone's. The server can turn it into one that it does. */
const pagePicture = async (id: string): Promise<Uint8Array | null> =>
  (await picture(fileUrl(id), PAGE)) ?? picture(printUrl(id), PAGE);

/** For a PDF that can't go into another one. This browser shows it anyway. */
async function pagesAsPictures(bytes: Uint8Array): Promise<Uint8Array | null> {
  const pdf = await openPdfFrom(bytes).catch(() => null);
  if (!pdf) return null;
  try {
    const pages: Uint8Array[] = [];
    // One after the other, because a phone has little memory.
    for (const page of pdf.pages) pages.push(await bytesOf(await page.toJpeg(PAGE.longest, PAGE.mostBytes)));
    return await picturesPdf(pages);
  } catch {
    return null;
  } finally {
    pdf.close();
  }
}

type Bound = ExhibitFile & { hasMarks?: boolean };

async function uploaded(
  { id, contentType }: Extract<ProofSource, { kind: 'file' }>['file'],
  fonts: PaperFonts,
): Promise<Bound | null> {
  if (contentType !== 'application/pdf') {
    const photo = await pagePicture(id);
    return photo && { bytes: await picturesPdf([photo]), isOurs: true };
  }
  const file = await read(fileUrl(id));
  if (!file) return null;
  const bytes = await bytesOf(file);
  const ready = await readyToBind(bytes, fonts).catch(() => null);
  if (ready) return { bytes: ready, isOurs: false };
  const pictures = await pagesAsPictures(await bytesOf(file));
  return pictures && { bytes: pictures, isOurs: true };
}

const photosIn = ({ blocks }: PdfPaper): PaperPhoto[] =>
  blocks.flatMap((block) => (block.kind === 'sides' ? block.sides.flatMap(({ photos }) => photos) : []));

async function written(paper: PdfPaper, fonts: PaperFonts): Promise<{ file: Bound; lost: number }> {
  const all = photosIn(paper);
  const outcomes = await aFewAtATime(all, ({ id }) => picture(printUrl(id), ROOM));
  const photos = new Map<string, Uint8Array>();
  outcomes.forEach((outcome, i) => {
    if (outcome.status === 'rejected') throw outcome.reason;
    const id = all[i]?.id;
    if (id !== undefined && outcome.value) photos.set(id, outcome.value);
  });
  const kept = ({ id }: PaperPhoto) => photos.has(id);
  const blocks = paper.blocks.map((block): PdfPaper['blocks'][number] => {
    if (block.kind !== 'sides') return block;
    const [before, after] = block.sides;
    return {
      ...block,
      sides: [
        { ...before, photos: before.photos.filter(kept) },
        { ...after, photos: after.photos.filter(kept) },
      ],
    };
  });
  const file = await drawPaper({ ...paper, blocks }, fonts, photos);
  return { file: { ...file, isOurs: true }, lost: all.length - photos.size };
}

/** Everything the owner picked as one PDF. It is made here, so no copy of it stays anywhere. */
export async function makeProof(
  proof: Proof,
  about: ProofCase,
  planned: readonly ProofExhibit[],
  fonts: PaperFonts,
  tell: (done: number) => void,
): Promise<MadeProof> {
  const exhibits: Exhibit[] = [];
  const lost: string[] = [];
  let hasMarks = false;
  for (const [i, { title, sources }] of planned.entries()) {
    tell(i);
    const files: Bound[] = [];
    for (const source of sources) {
      if (source.kind === 'file') {
        const file = await uploaded(source.file, fonts);
        if (file) files.push(file);
        else lost.push(source.file.name);
      } else {
        const paper = await written(source.paper, fonts);
        files.push(paper.file);
        if (paper.lost > 0) lost.push(t`${plural(paper.lost, 'photo')} of the rooms`);
      }
    }
    hasMarks ||= files.some((file) => file.hasMarks);
    if (files.length > 0) exhibits.push({ title, files });
  }
  const { bytes, pages } = await bindPdf(
    {
      title: 'Records of a tenancy',
      cover: (contents, withMarks) => coverPaper(proof, about, contents, withMarks),
      exhibits,
      hasMarks,
    },
    fonts,
  );
  return { bytes, pages, lost, hasMarks };
}
