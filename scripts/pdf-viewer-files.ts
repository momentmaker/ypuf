import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

/** Where the website finds them. src/client/pdf-viewer.ts says so to the viewer. */
const FOLDER = 'pdfjs';

const viewer = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));

/**
 * What scans need to show, without WebAssembly, which the security policy doesn't allow. The fonts that a PDF may leave
 * out, and the maps that Chinese, Japanese, and Korean ones need.
 */
const FILES = [
  ...['jbig2_nowasm_fallback.js', 'openjpeg_nowasm_fallback.js'].map((name) => ['wasm', name] as const),
  ...['standard_fonts', 'cmaps'].flatMap((folder) =>
    readdirSync(join(viewer, folder)).map((name) => [folder, name] as const),
  ),
].map(([folder, name]) => ({
  path: `${FOLDER}/${folder}/${name}`,
  bytes: () => readFileSync(join(viewer, folder, name)),
}));

/** The PDF viewer loads some files by itself, by their names, so they go along as they are. */
export const pdfViewerFiles: Plugin = {
  name: 'pdf-viewer-files',
  applyToEnvironment: ({ name }) => name === 'client',
  generateBundle() {
    for (const { path, bytes } of FILES) this.emitFile({ type: 'asset', fileName: path, source: bytes() });
  },
  configureServer({ middlewares }) {
    middlewares.use((request, response, next) => {
      const file = FILES.find(({ path }) => request.url === `/${path}`);
      if (!file) return next();
      response.setHeader(
        'content-type',
        file.path.endsWith('.js') ? 'text/javascript' : 'application/octet-stream',
      );
      response.end(file.bytes());
    });
  },
};
