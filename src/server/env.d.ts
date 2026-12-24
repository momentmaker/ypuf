declare namespace Cloudflare {
  interface Env {
    /** A secret, so it is set with `wrangler secret put` and is not in wrangler.jsonc. */
    BETTER_AUTH_SECRET: string;
    /** Optional secret. Without it, every email goes through Cloudflare. */
    RESEND_API_KEY?: string;
  }
}
