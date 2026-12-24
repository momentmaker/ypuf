/// <reference types="vite/types/importMeta.d.ts" />

declare namespace Cloudflare {
  interface Env {
    /** Optional, so it cannot be declared in cloudflare.config.ts, where every secret is required. */
    RESEND_API_KEY?: string;
  }
}
