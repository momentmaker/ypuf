import { PAPER_FONT_PATHS, type PaperFonts } from '../shared/papers/font-paths.ts';
import { say, t } from '../shared/translate.ts';
import { ApiError } from './api.ts';

const MS_PER_MINUTE = 60_000;

async function readFont(path: string): Promise<ArrayBuffer> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.arrayBuffer();
}

function saveFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), MS_PER_MINUTE);
}

/** Such as "Residential lease, 2210 Oakline Ave.pdf". */
export const pdfNameFor = (title: string, address: string | undefined): string =>
  `${[title, address?.split(',')[0]?.trim()]
    .filter(Boolean)
    .join(', ')
    .replace(/[\\/:*?"<>|]/g, '-')}.pdf`;

/** Draws it here, with the same fonts as the website, and saves it like a download. */
export async function savePdf(name: string, draw: (fonts: PaperFonts) => Promise<Uint8Array>): Promise<void> {
  const [regular, bold, title] = await Promise.all([
    readFont(PAPER_FONT_PATHS.regular),
    readFont(PAPER_FONT_PATHS.bold),
    readFont(PAPER_FONT_PATHS.title),
  ]);
  try {
    const bytes = await draw({ regular, bold, title });
    saveFile(new File([bytes as BlobPart], name, { type: 'application/pdf' }));
  } catch (error) {
    const [{ LettersMissing }, { PdfProblem }] = await Promise.all([
      import('../shared/papers/pdf.ts'),
      import('../shared/papers/own-pdf.ts'),
    ]);
    if (error instanceof PdfProblem) throw new ApiError('invalid_input', say(error.message));
    if (!(error instanceof LettersMissing)) throw error;
    throw new ApiError(
      'invalid_input',
      t`The PDF can’t show these letters yet: ${error.letters}. Print it instead.`,
    );
  }
}
