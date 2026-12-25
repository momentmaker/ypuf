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

interface FromCamera {
  /** Such as "2019:03:02 14:05:09". */
  takenAt: string;
  end?: 'big' | 'little';
}

/** Says when and where it was taken, and which way is up, as phones do. */
export function photoFromCamera({ takenAt, end = 'little' }: FromCamera): Uint8Array<ArrayBuffer> {
  const isLittle = end === 'little';
  const tiff = new Uint8Array(140);
  const view = new DataView(tiff.buffer);
  tiff.set(text(isLittle ? 'II' : 'MM'));
  view.setUint16(2, 42, isLittle);
  view.setUint32(4, 8, isLittle);
  const list = (at: number, entries: [tag: number, type: number, count: number, value: number][]) => {
    view.setUint16(at, entries.length, isLittle);
    for (const [i, [tag, type, count, value]] of entries.entries()) {
      const entry = at + 2 + i * 12;
      view.setUint16(entry, tag, isLittle);
      view.setUint16(entry + 2, type, isLittle);
      view.setUint32(entry + 4, count, isLittle);
      view.setUint32(entry + 8, value, isLittle);
    }
  };
  const lists = { exif: 50, gps: 80, takenAt: 100 };
  list(8, [
    [0x0112, 4, 1, 6],
    [0x8769, 4, 1, lists.exif],
    [0x8825, 4, 1, lists.gps],
  ]);
  list(lists.exif, [
    [0x9000, 4, 1, 232],
    [0x9003, 2, 20, lists.takenAt],
  ]);
  list(lists.gps, [[0x0001, 2, 2, 0x4e000000]]);
  tiff.set(text(takenAt), lists.takenAt);
  const body = join(text('Exif\0\0'), tiff);
  const length = body.length + 2;
  return join([0xff, 0xd8, 0xff, 0xe1, length >>> 8, length & 255], body, JPEG.subarray(2));
}
