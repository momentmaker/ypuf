import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import type { ContentType } from './files.ts';

const MODEL = 'claude-haiku-5-5';
/** Lower efforts missed more totals in pancakemaker's test with 41 real receipts. */
const EFFORT = 'high';
const MOST_ANSWER_TOKENS = 8000;

/** The most this model looks at. Cloudflare turns the photo upright and drops where it was taken. */
const LONGEST_SIDE = 2576;
const QUALITY = 85;

export const MAX_PDF_BYTES = 10 * 1024 * 1024;
/** Around ten pages. */
const MOST_PDF_TOKENS = 60_000;

/** Someone is watching the form, so it gives up long before the library would. */
const GIVE_UP_AFTER_MS = 45_000;

export const claudeWith = (apiKey: string, giveUpAfterMs = GIVE_UP_AFTER_MS): Anthropic =>
  new Anthropic({ apiKey, maxRetries: 1, timeout: giveUpAfterMs });

/** A photo or a PDF. */
export interface Picture {
  bytes: ArrayBuffer;
  contentType: ContentType;
}

const toBase64 = (bytes: ArrayBuffer): string => Buffer.from(bytes).toString('base64');

/** Too big, not a picture, or of a kind it doesn't know. Any other trouble is Cloudflare's own, and passes. */
const BROKEN_PHOTO = new Set([9402, 9412, 9413, 9520, 9523]);

const isBrokenPhoto = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && BROKEN_PHOTO.has(Number(error.code));

async function shrink(images: ImagesBinding, { bytes }: Picture): Promise<ArrayBuffer> {
  const photo = new Blob([bytes]).stream();
  const smaller = await images
    .input(photo)
    .transform({ width: LONGEST_SIDE, height: LONGEST_SIDE, fit: 'scale-down' })
    .output({ format: 'image/jpeg', quality: QUALITY });
  return smaller.response().arrayBuffer();
}

async function fileBlock(
  images: ImagesBinding,
  picture: Picture,
): Promise<Anthropic.ImageBlockParam | Anthropic.DocumentBlockParam> {
  if (picture.contentType === 'application/pdf') {
    const data = toBase64(picture.bytes);
    return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } };
  }
  return jpegBlock(await shrink(images, picture));
}

interface Question<Shape extends z.ZodType> {
  instructions: string;
  request: string;
  shape: Shape;
}

type Reading<Answer> =
  { problem: null; answer: Answer } | { problem: 'unreadable' | 'too_long'; answer?: never };

/** Rejects when it's worth trying again, such as when Claude can't be reached. */
export async function readPicture<Shape extends z.ZodType>(
  claude: Anthropic,
  images: ImagesBinding,
  picture: Picture,
  question: Question<Shape>,
): Promise<Reading<z.infer<Shape>>> {
  const isPdf = picture.contentType === 'application/pdf';
  if (isPdf && picture.bytes.byteLength > MAX_PDF_BYTES) return { problem: 'too_long' };
  try {
    const file = await fileBlock(images, picture);
    return await ask(claude, [file], question, isPdf ? MOST_PDF_TOKENS : undefined);
  } catch (error) {
    if (isBrokenPhoto(error)) return { problem: 'unreadable' };
    throw error;
  }
}

/** The pages of one paper, in order, as JPEGs that are small enough already. */
export const readPages = <Shape extends z.ZodType>(
  claude: Anthropic,
  pages: readonly ArrayBuffer[],
  question: Question<Shape>,
  mostTokens: number,
): Promise<Reading<z.infer<Shape>>> => ask(claude, pages.map(jpegBlock), question, mostTokens);

const jpegBlock = (bytes: ArrayBuffer): Anthropic.ImageBlockParam => ({
  type: 'image',
  source: { type: 'base64', media_type: 'image/jpeg', data: toBase64(bytes) },
});

/** `mostTokens` is for what can be longer than one page, so that nobody pays for a book. */
async function ask<Shape extends z.ZodType>(
  claude: Anthropic,
  files: Anthropic.ContentBlockParam[],
  { instructions, request, shape }: Question<Shape>,
  mostTokens?: number,
): Promise<Reading<z.infer<Shape>>> {
  const messages: Anthropic.MessageParam[] = [
    { role: 'user', content: [...files, { type: 'text', text: request }] },
  ];
  if (mostTokens !== undefined) {
    const question = { model: MODEL, system: instructions, messages };
    const { input_tokens: tokens } = await claude.messages.countTokens(question);
    if (tokens > mostTokens) return { problem: 'too_long' };
  }
  try {
    const { stop_reason: ending, parsed_output: answer } = await claude.messages.parse({
      model: MODEL,
      max_tokens: MOST_ANSWER_TOKENS,
      system: instructions,
      messages,
      output_config: { effort: EFFORT, format: zodOutputFormat(shape) },
    });
    if (ending !== 'end_turn' || answer === null) return { problem: 'unreadable' };
    return { problem: null, answer };
  } catch (error) {
    const isUselessAnswer =
      error instanceof Anthropic.AnthropicError && !(error instanceof Anthropic.APIError);
    if (isUselessAnswer) return { problem: 'unreadable' };
    throw error;
  }
}

/** What a model wrote, as one line of a sensible length. */
export function oneLine(text: string | null, maxLength: number): string | null {
  const line = (text ?? '')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .trim()
    .slice(0, maxLength)
    .toWellFormed();
  return line || null;
}
