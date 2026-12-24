declare namespace Cloudflare {
  interface Env {
    /** A secret, so it is set with `wrangler secret put` and is not in wrangler.jsonc. */
    BETTER_AUTH_SECRET: string;
  }
}
