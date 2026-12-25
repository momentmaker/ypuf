import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { ON_THIS_COMPUTER, readHosting } from './scripts/hosting.ts';
import { pdfViewerFiles } from './scripts/pdf-viewer-files.ts';

const { address } = readHosting() ?? ON_THIS_COMPUTER;

/** The picture that messages show under a link to ypuf. It only works with a whole address. */
const linkPreview: Plugin = {
  name: 'link-preview',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { property: 'og:image', content: new URL('/preview.jpg', address).href } },
    { tag: 'meta', attrs: { property: 'og:image:width', content: '1200' } },
    { tag: 'meta', attrs: { property: 'og:image:height', content: '630' } },
  ],
};

export default defineConfig({
  plugins: [react(), pdfViewerFiles, cloudflare(), linkPreview],
  // The security policy allows fonts from this site only, not fonts written into the stylesheet.
  build: { assetsInlineLimit: 0 },
  // Sign-in only works on the address in APP_URL, so the port may not wander.
  server: { port: 8787, strictPort: true },
  preview: { port: 8787, strictPort: true },
});
