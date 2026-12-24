import { type Browser, browser, ORIGIN } from './browser.ts';

const REDIRECT_URI = 'http://127.0.0.1:43210/callback';
const DEFAULT_SCOPE = 'openid offline_access ypuf:read ypuf:write';

function base64Url(bytes: ArrayBuffer | Uint8Array): string {
  return Buffer.from(bytes as Uint8Array).toString('base64url');
}

async function readJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!response.ok) throw new Error(`${response.status} ${text}`);
  return JSON.parse(text) as T;
}

interface ConnectOptions {
  scope?: string;
  /** For a person who isn't signed in yet. Takes the agent's request, and answers with where to go on. */
  signIn?: (agentRequest: string) => Promise<string>;
}

/** Follows the steps a real agent takes: discover, register, ask the person, trade the code for a token. */
export async function connectAgent(person: Browser, options: ConnectOptions = {}) {
  const network = browser();
  const scope = options.scope ?? DEFAULT_SCOPE;
  const resource = await readJson<{ authorization_servers: [string] }>(
    await network.fetch('/.well-known/oauth-protected-resource/mcp'),
  );
  const issuer = new URL(resource.authorization_servers[0]);
  const server = await readJson<
    Record<'authorization_endpoint' | 'token_endpoint' | 'registration_endpoint', string>
  >(await network.fetch(`/.well-known/oauth-authorization-server${issuer.pathname}`));
  const client = await readJson<{ client_id: string }>(
    await network.postJson(server.registration_endpoint, {
      client_name: 'Test Agent',
      redirect_uris: [REDIRECT_URI],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    }),
  );

  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const authorizeUrl = new URL(server.authorization_endpoint);
  authorizeUrl.search = new URLSearchParams({
    response_type: 'code',
    client_id: client.client_id,
    redirect_uri: REDIRECT_URI,
    scope,
    state: 'test-state',
    code_challenge: base64Url(challenge),
    code_challenge_method: 'S256',
    resource: `${ORIGIN}/mcp`,
  }).toString();
  const answer = await person.fetch(authorizeUrl.toString());
  const nextUrl = new URL(answer.headers.get('location') ?? 'missing', ORIGIN);
  const consentUrl =
    nextUrl.pathname === '/sign-in' && options.signIn
      ? new URL(await options.signIn(nextUrl.search.slice(1)), ORIGIN)
      : nextUrl;
  if (consentUrl.pathname !== '/connect') throw new Error(`Expected the consent page, got ${consentUrl}`);

  const consent = await readJson<{ url: string }>(
    await person.postJson('/api/auth/oauth2/consent', {
      accept: true,
      oauth_query: consentUrl.search.slice(1),
    }),
  );
  const code = new URL(consent.url).searchParams.get('code');
  const token = await readJson<{ access_token: string; refresh_token: string }>(
    await network.fetch(server.token_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: client.client_id,
        redirect_uri: REDIRECT_URI,
        code: code ?? 'missing',
        code_verifier: verifier,
        resource: `${ORIGIN}/mcp`,
      }).toString(),
    }),
  );

  const send = (method: string, params: Record<string, unknown>) =>
    network.fetch('/mcp', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token.access_token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-06-18',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });

  async function request<T>(method: string, params: Record<string, unknown>): Promise<T> {
    const response = await send(method, params);
    const text = await response.text();
    const json = response.headers.get('content-type')?.includes('text/event-stream')
      ? text
          .split('\n')
          .find((row) => row.startsWith('data: '))
          ?.slice('data: '.length)
      : text;
    const message = JSON.parse(json ?? 'null') as { result?: T; error?: unknown };
    if (!message?.result) throw new Error(`${method} failed: ${response.status} ${text}`);
    return message.result;
  }

  return {
    send,
    /** What an agent does by itself when its hour is up. */
    renew: () =>
      network.fetch(server.token_endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: client.client_id,
          refresh_token: token.refresh_token,
          resource: `${ORIGIN}/mcp`,
        }).toString(),
      }),
    tools: async () =>
      (await request<{ tools: { name: string; annotations: { readOnlyHint: boolean } }[] }>('tools/list', {}))
        .tools,
    async call(name: string, args: Record<string, unknown> = {}) {
      // biome-ignore lint/suspicious/noExplicitAny: tests read many different result shapes
      const result = await request<{ isError?: boolean; content: any[] }>('tools/call', {
        name,
        arguments: args,
      });
      const [first] = result.content;
      const data = first?.type === 'text' && !result.isError ? JSON.parse(first.text) : null;
      return { ...result, data };
    },
  };
}
