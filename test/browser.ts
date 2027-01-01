import { env } from 'cloudflare:workers';
import { createApp } from '../src/server/app.ts';
import type { EmailMessage } from '../src/server/context.ts';
import { pictureOf } from './samples.ts';
import { pushService } from './support.ts';

export const ORIGIN = 'http://localhost:8787';

export const sentEmails: EmailMessage[] = [];

export const WEBSITE = '<!doctype html><title>ypuf</title>';

/** Email to this address never goes out. */
export const UNDELIVERABLE = 'undeliverable@example.com';

const app = createApp({
  sendEmail: async (_env, message) => {
    if (message.to === UNDELIVERABLE) throw new Error('No email service would take this');
    sentEmails.push(message);
  },
  readPicture: (_, name) => pictureOf(name),
  readWebsite: async () => new Response(WEBSITE),
  askWeather: async () => {
    throw new Error('There is no weather in the tests');
  },
  sendToPushService: pushService,
});

let visitorCount = 0;

/** A visitor with their own cookies and network address, so rate limits don't mix between tests. */
export class Browser {
  readonly #cookies = new Map<string, string>();
  readonly #address: string;
  readonly #env: Cloudflare.Env;

  constructor(vars: Partial<Cloudflare.Env> = {}) {
    this.#env = { ...env, ...vars };
    visitorCount += 1;
    this.#address = `10.0.${Math.floor(visitorCount / 250)}.${(visitorCount % 250) + 1}`;
  }

  async fetch(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('cf-connecting-ip', this.#address);
    if (this.#cookies.size > 0) {
      headers.set('cookie', [...this.#cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    }
    const request = new Request(new URL(path, ORIGIN), { ...init, headers, redirect: 'manual' });
    const response = await app.fetch(request, this.#env, {
      waitUntil: () => {},
      passThroughOnException: () => {},
    } as unknown as ExecutionContext);
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = ''] = cookie.split(';');
      const separator = pair.indexOf('=');
      this.#cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    return response;
  }

  postJson(path: string, body: unknown): Promise<Response> {
    return this.fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify(body),
    });
  }

  requestCode(email: string, search = ''): Promise<Response> {
    return this.postJson(`/api/auth/email-otp/send-verification-otp${search}`, { email, type: 'sign-in' });
  }

  enterCode(email: string, otp: string): Promise<Response> {
    return this.postJson('/api/auth/sign-in/email-otp', { email, otp });
  }

  async signIn(email: string): Promise<this> {
    await this.requestCode(email);
    const code = sentEmails.findLast((message) => message.to === email)?.subject.slice(-6);
    if (!code) throw new Error(`No code was sent to ${email}`);
    const response = await this.enterCode(email, code);
    if (!response.ok) throw new Error(`Signing in failed: ${response.status} ${await response.text()}`);
    return this;
  }

  // biome-ignore lint/suspicious/noExplicitAny: tests read many different result shapes
  async op(name: string, input: unknown = {}): Promise<{ status: number; body: any }> {
    const response = await this.postJson(`/api/op/${name}`, input);
    return { status: response.status, body: await response.json() };
  }
}

export function browser(...options: ConstructorParameters<typeof Browser>): Browser {
  return new Browser(...options);
}
