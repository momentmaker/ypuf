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

/** A real picture, all in one color. */
export async function photoOf(width: number, height: number): Promise<Uint8Array<ArrayBuffer>> {
  const packed = async (bytes: Uint8Array<ArrayBuffer>) =>
    new Uint8Array(
      await new Response(
        new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate')),
      ).arrayBuffer(),
    );
  const four = (value: number) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  const checkOf = (bytes: Uint8Array) => {
    let check = 0xffffffff;
    for (const byte of bytes) {
      check ^= byte;
      for (let bit = 0; bit < 8; bit += 1) check = check & 1 ? (check >>> 1) ^ 0xedb88320 : check >>> 1;
    }
    return (check ^ 0xffffffff) >>> 0;
  };
  const part = (name: string, body: Uint8Array | number[]) => {
    const named = join(text(name), body);
    return join(four(body.length), named, four(checkOf(named)));
  };
  const rows = new Uint8Array((width + 1) * height).fill(120);
  for (let y = 0; y < height; y += 1) rows[y * (width + 1)] = 0;
  return join(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    part('IHDR', [...four(width), ...four(height), 8, 0, 0, 0, 0]),
    part('IDAT', await packed(rows)),
    part('IEND', []),
  );
}
