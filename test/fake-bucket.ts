import { AwsV4Signer } from 'aws4fetch';
import { strFromU8, unzipSync } from 'fflate';

type Answer = () => Promise<Response>;

const refusal = (status: number, code: string) => async () =>
  new Response(`<?xml version="1.0"?><Error><Code>${code}</Code></Error>`, { status });

/** Stands in for a storage company. It keeps what it is sent, until it is told to do something else. */
export class FakeBucket {
  readonly objects = new Map<string, Uint8Array>();
  readonly requests: Request[] = [];
  #special: { answer: Answer; appliesTo: (path: string, request: Request) => boolean; after: number } | null =
    null;

  readonly send = async (request: Request): Promise<Response> => {
    this.requests.push(request);
    const path = new URL(request.url).pathname.split('/').slice(1).map(decodeURIComponent).join('/');
    const special = this.#special;
    if (special?.appliesTo(path, request) && special.after-- <= 0) return special.answer();
    if (request.method === 'HEAD') return new Response(null, { status: this.objects.has(path) ? 200 : 404 });
    if (request.method === 'GET') {
      const bytes = this.objects.get(path);
      return bytes ? new Response(bytes.slice()) : refusal(404, 'NoSuchKey')();
    }
    this.objects.set(path, new Uint8Array(await request.arrayBuffer()));
    return new Response(null, { headers: { etag: '"made-up"' } });
  };

  /** `after` lets that many uploads through first. `only` picks the uploads it is about. */
  answer(answer: Answer, { after = 0, only = '' }: { after?: number; only?: string } = {}): void {
    const appliesTo = (path: string, request: Request) =>
      path.includes(only) && (request.method === 'PUT' || (after === 0 && only === ''));
    this.#special = { answer, appliesTo, after };
  }

  refuse(status: number, code: string, options: { after?: number; only?: string } = {}): void {
    this.answer(refusal(status, code), options);
  }

  /** `only` picks the files it is about. Without it, nothing can be read. */
  refuseReading(status: number, code: string, only = ''): void {
    const appliesTo = (path: string, request: Request) => request.method === 'GET' && path.includes(only);
    this.#special = { answer: refusal(status, code), appliesTo, after: 0 };
  }

  /** Refuses this many uploads and then works. */
  stumble(status: number, times: number): void {
    let left = times;
    this.#special = {
      answer: refusal(status, 'SlowDown'),
      appliesTo: (_path, request) => request.method === 'PUT' && left-- > 0,
      after: 0,
    };
  }

  accept(): void {
    this.#special = null;
  }

  /** What was uploaded since the last time this was asked, by file name. */
  takeUploads(): string[] {
    const names = this.requests
      .filter((request) => request.method === 'PUT')
      .map((request) => decodeURIComponent(request.url).split('/').at(-1) ?? '');
    this.requests.length = 0;
    return names;
  }

  /** Whether the last request was signed with this key, checked the way a storage company would. */
  async lastSignedWith(accessKeyId: string, secretAccessKey: string): Promise<boolean> {
    const { url, method, headers } = this.requests.at(-1) ?? new Request('https://nothing.example.com');
    const [, region] =
      /Credential=[^/]+\/\d{8}\/([^/]+)\/s3\//.exec(headers.get('authorization') ?? '') ?? [];
    const signer = new AwsV4Signer({
      url,
      method,
      accessKeyId,
      secretAccessKey,
      service: 's3',
      region: region ?? '',
      datetime: headers.get('x-amz-date') ?? '',
    });
    return (await signer.sign()).headers.get('authorization') === headers.get('authorization');
  }

  /** Paths inside the folder ypuf made. */
  paths(): string[] {
    return [...this.objects.keys()].map((path) => path.split('/').slice(3).join('/'));
  }

  folders(): string[] {
    return [...new Set([...this.objects.keys()].map((path) => path.split('/').slice(1, 3).join('/')))];
  }

  read(path: string): Uint8Array {
    const [, bytes] = [...this.objects].find(([key]) => key.endsWith(`/${path}`)) ?? [];
    if (!bytes) throw new Error(`${path} is missing. The bucket has: ${this.paths().join(', ')}`);
    return bytes;
  }

  readRecord(zipPath: string, name: string): string {
    const files = unzipSync(this.read(zipPath));
    const bytes = files[name];
    if (!bytes) throw new Error(`${name} is missing. The ZIP has: ${Object.keys(files).join(', ')}`);
    return strFromU8(bytes);
  }
}
