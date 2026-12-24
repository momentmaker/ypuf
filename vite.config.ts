import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), cloudflare()],
  // The security policy allows fonts from this site only, not fonts written into the stylesheet.
  build: { assetsInlineLimit: 0 },
  // Sign-in only works on the address in APP_URL, so the port may not wander.
  server: { port: 8787, strictPort: true },
  preview: { port: 8787, strictPort: true },
});
