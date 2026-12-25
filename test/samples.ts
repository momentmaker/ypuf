const text = (value: string) => new TextEncoder().encode(value);

function join(...parts: (Uint8Array | number[])[]): Uint8Array<ArrayBuffer> {
  return new Uint8Array(parts.flatMap((part) => [...part]));
}

export const JPEG = join([0xff, 0xd8, 0xff, 0xe0], text('a small receipt photo'));
export const PNG = join([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], text('pixels'));
export const WEBP = join(text('RIFF'), [1, 0, 0, 0], text('WEBPVP8 '));
export const HEIC = join([0, 0, 0, 24], text('ftypheic'), text('iphone photo'));
export const PDF = text('%PDF-1.7 lease');
export const HTML = text('<html><script>alert(1)</script></html>');
export const SVG = text('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
export const MP4 = join([0, 0, 0, 24], text('ftypisom'), text('video'));

/** One of the demo's pictures, or its PDF. */
export const pictureOf = async (name: string): Promise<ReadableStream<Uint8Array> | null> =>
  new Response(name.endsWith('.pdf') ? PDF : JPEG).body;
