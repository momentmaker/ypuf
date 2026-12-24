import { AwsClient } from 'aws4fetch';
import { AppError } from './errors.ts';
import { readUpTo } from './files.ts';

const TIMEOUT_MS = 60_000;
const PAUSE_MS = 500;
/** A busy bucket is asked once more. */
export const MOST_REQUESTS_EACH = 2;
const MAX_ANSWER_LENGTH = 4096;

export interface Bucket {
  endpoint: string;
  name: string;
  keyId: string;
  secretKey: string;
}

export type SendToBucket = (request: Request) => Promise<Response>;

/** "bucket" stops everything, "file" is about one file, and "silence" could be either. */
type ProblemKind = 'bucket' | 'file' | 'silence';

/** The message is for the bucket's owner. */
export class BucketProblem extends Error {
  readonly kind: ProblemKind;

  constructor(kind: ProblemKind, message: string) {
    super(message);
    this.name = 'BucketProblem';
    this.kind = kind;
  }
}

interface Answer {
  ok: boolean;
  status: number;
  /** The storage company's name for what went wrong. */
  code: string;
  /** Storage answers an upload with a checksum. Other websites don't. */
  hasReceipt: boolean;
  /** Only when it was asked for. */
  bytes: Uint8Array<ArrayBuffer> | null;
}

export const hostOf = (endpoint: string) => new URL(endpoint).host;

/** Storage companies put it after "s3" in the address. The rest accept the usual one. */
function regionOf(endpoint: string): string {
  const host = hostOf(endpoint);
  if (host.endsWith('.r2.cloudflarestorage.com')) return 'auto';
  if (host.endsWith('.digitaloceanspaces.com')) return host.split('.')[0] ?? '';
  const [, region] = /^s3[.-]([a-z\d-]+)\./.exec(host.replace('.dualstack.', '.')) ?? [];
  return region && region !== 'amazonaws' ? region : 'us-east-1';
}

/** Encodes more than a browser would, because the signature covers the path exactly as it is written. */
function encodePath(path: string): string {
  const percentEncode = (character: string) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`;
  return path
    .split('/')
    .map((part) => encodeURIComponent(part).replace(/[!'()*]/g, percentEncode))
    .join('/');
}

export interface BucketFile {
  path: string;
  body: string | ArrayBuffer;
  contentType: string;
}

export interface OpenBucket {
  put(file: BucketFile): Promise<void>;
  /** Null when it isn't there. A key that may not look around gets the same answer for that as for a wrong key. */
  get(path: string, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null>;
  /** Null when the key may not look. */
  has(path: string): Promise<boolean | null>;
  /** For the first file. Some websites accept anything and keep nothing. */
  putAndCheck(file: BucketFile): Promise<void>;
}

export function openBucket(send: SendToBucket, bucket: Bucket): OpenBucket {
  const client = new AwsClient({
    accessKeyId: bucket.keyId,
    secretAccessKey: bucket.secretKey,
    service: 's3',
    region: regionOf(bucket.endpoint),
  });

  async function ask(path: string, init: RequestInit, mostBytes = 0): Promise<Answer> {
    const request = await client.sign(`${bucket.endpoint}/${bucket.name}/${encodePath(path)}`, {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    try {
      const response = await send(request);
      const { ok, status, headers } = response;
      const hasReceipt = headers.has('etag');
      if (ok && mostBytes > 0) {
        return { ok, status, code: '', hasReceipt, bytes: await readUpTo(response.body, mostBytes) };
      }
      return { ok, status, code: await errorCodeIn(response), hasReceipt, bytes: null };
    } catch (error) {
      if (error instanceof AppError) throw error;
      console.warn(`A backup bucket did not answer: ${error}`);
      throw new BucketProblem('silence', notAnswering(bucket));
    }
  }

  async function askTwice(path: string, init: RequestInit, mostBytes?: number): Promise<Answer> {
    const answer = await ask(path, init, mostBytes);
    if (!isBusy(answer.status)) return answer;
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    return ask(path, init, mostBytes);
  }

  async function put({ path, body, contentType }: BucketFile): Promise<void> {
    const answer = await askTwice(path, { method: 'PUT', headers: { 'content-type': contentType }, body });
    if (!answer.ok) throw explain(bucket, answer);
    if (!answer.hasReceipt) throw notStorage(bucket);
  }

  async function get(path: string, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
    const answer = await askTwice(path, { method: 'GET' }, maxBytes);
    const isMissing = answer.status === 404 && answer.code !== 'NoSuchBucket';
    if (isMissing || (answer.status === 403 && answer.code === 'AccessDenied')) return null;
    if (!answer.ok) throw explain(bucket, answer);
    return answer.bytes;
  }

  async function has(path: string): Promise<boolean | null> {
    const { ok, status } = await askTwice(path, { method: 'HEAD' });
    if (ok) return true;
    return status === 404 ? false : null;
  }

  return {
    put,
    get,
    has,
    async putAndCheck(file) {
      await put(file);
      if ((await has(file.path)) === false) throw notStorage(bucket);
    },
  };
}

async function errorCodeIn(response: Response): Promise<string> {
  const decoder = new TextDecoder();
  let text = '';
  for await (const chunk of response.body ?? []) {
    text += decoder.decode(chunk, { stream: true });
    if (text.length >= MAX_ANSWER_LENGTH) break;
  }
  return /<Code>([A-Za-z]{1,64})<\/Code>/.exec(text)?.[1] ?? '';
}

const isBusy = (status: number) => status === 429 || status >= 500;

const notAnswering = ({ endpoint }: Bucket) => `${hostOf(endpoint)} isn't answering right now.`;

const notStorage = ({ endpoint }: Bucket) =>
  new BucketProblem('bucket', `${hostOf(endpoint)} isn't a storage bucket. Check its address.`);

function explain(bucket: Bucket, { status, code }: Answer): BucketProblem {
  const host = hostOf(bucket.endpoint);
  const about = (message: string) => new BucketProblem('bucket', message);
  if (code === 'SignatureDoesNotMatch') {
    return about('The secret access key is wrong. Copy it again, or make a new key.');
  }
  if (code === 'InvalidAccessKeyId' || status === 401) {
    return about(`${host} doesn't know that access key ID. Copy it again, or make a new key.`);
  }
  if ((status >= 300 && status < 400) || code === 'AuthorizationHeaderMalformed') {
    return about(`The bucket "${bucket.name}" is in another region than ${host}. Check its address.`);
  }
  if (status === 403) {
    return about(
      `That key can't add files to "${bucket.name}". It needs read and write access, and the bucket needs room.`,
    );
  }
  if (status === 404) return about(`There is no bucket called "${bucket.name}" at ${host}.`);
  if (isBusy(status)) return new BucketProblem('silence', notAnswering(bucket));
  return new BucketProblem('file', `${host} refused it (${[status, code].filter(Boolean).join(' ')}).`);
}
