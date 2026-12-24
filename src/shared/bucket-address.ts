/** Hosts that put the bucket's name in front, such as rentals.s3.us-east-2.amazonaws.com. */
const NAMED_HOST = /^([^.]+)\.(s3[.-].+|[^.]+\.digitaloceanspaces\.com)$/;

/** At these, the rest of the address can only be a bucket's name. Elsewhere it may lead to the storage itself. */
const KNOWN_COMPANY = /\.(r2\.cloudflarestorage|amazonaws|backblazeb2|digitaloceanspaces)\.com$/;

const hasScheme = (address: string) => /^[a-z][a-z\d+.-]*:\/\//i.test(address);

function parse(address: string): URL | null {
  const text = address.trim();
  return URL.parse(hasScheme(text) ? text : `https://${text}`);
}

const segmentsOf = (url: URL) => url.pathname.split('/').filter(Boolean);

/** The bucket's name, when the address has it. */
export function bucketIn(address: string): string | null {
  const url = parse(address);
  if (!url) return null;
  return NAMED_HOST.exec(url.hostname)?.[1] ?? segmentsOf(url).at(-1) ?? null;
}

function isPublicHost(hostname: string): boolean {
  const isNumber = /^[\d.]+$/.test(hostname) || hostname.startsWith('[');
  return hostname.includes('.') && !isNumber;
}

/**
 * The storage company's own address, without the bucket, from whatever the owner copied.
 * Null when it is not a place on the internet that takes encrypted connections.
 */
export function endpointOf(
  address: string,
  bucket: string,
  { isLocalAllowed = false }: { isLocalAllowed?: boolean } = {},
): string | null {
  const url = parse(address);
  if (!url || url.username || url.password || url.search || url.hash) return null;
  const isLocal = isLocalAllowed && url.hostname === 'localhost' && /^https?:$/.test(url.protocol);
  if (!isLocal && !(url.protocol === 'https:' && isPublicHost(url.hostname))) return null;

  const [, name, host = url.host] = NAMED_HOST.exec(url.host) ?? [];
  if (KNOWN_COMPANY.test(url.hostname)) return `${url.protocol}//${host}`;
  const segments = segmentsOf(url);
  if (segments.at(-1) === bucket) segments.pop();
  return [`${url.protocol}/`, name === bucket ? host : url.host, ...segments].join('/');
}
