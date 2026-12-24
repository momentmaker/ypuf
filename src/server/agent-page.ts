import { html, raw } from 'hono/html';
import type { Actor } from './context.ts';
import type { Operation } from './operation.ts';

/** Nothing on these pages runs, loads, or goes anywhere else. */
export const AGENT_PAGE_HEADERS = {
  'cache-control': 'no-store',
  'content-security-policy':
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'x-robots-tag': 'noindex',
};

type Markup = ReturnType<typeof html>;

const STYLE = `body{max-width:46rem;margin:3rem auto;padding:0 1.25rem;font:1.0625rem/1.5 system-ui,sans-serif;color:#16203a}
label{display:block;margin:1rem 0 .25rem;font-weight:600}
input,select,textarea{box-sizing:border-box;width:100%;padding:.6rem;font:inherit;border:1px solid #76829e;border-radius:.6rem}
textarea,pre{font:.9375rem/1.45 ui-monospace,monospace}
button{margin-top:1rem;padding:.7rem 1.5rem;font:inherit;font-weight:600;border:0;border-radius:99px;background:#ffd27a;color:#1c2036}
pre{padding:1rem;background:#f1f5fa;border-radius:.6rem;white-space:pre-wrap;overflow-wrap:anywhere}
.problem{color:#a32c1b;font-weight:600}`;

const page = (title: string, content: Markup): Markup => html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${title}</title>
<style>${raw(STYLE)}</style>
</head>
<body>
<h1>${title}</h1>
${content}
</body>
</html>`;

export const signInPage = (problem?: string): Markup =>
  page(
    'ypuf, for AI agents',
    html`<p>This page is for an AI whose person made it a login. Fill it in from your vault. If there’s nothing in your vault yet, send your person the link to it. Never ask for the password in a chat.</p>
<p>Are you a person? <a href="/">Your rentals are over here</a>.</p>
${problem ? html`<p class="problem" role="alert">${problem}</p>` : ''}
<form method="post" action="/agent/sign-in">
<label for="username">Username</label>
<input id="username" name="username" autocomplete="username">
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required>
<button>Sign in</button>
</form>
<p><a href="/agents.md">How all of this works</a></p>`,
  );

export interface Answer {
  tool: string;
  input: string;
  /** What came back, or what went wrong. */
  result?: string;
  problem?: string;
}

export const workPage = (actor: Actor, offered: Operation[], answer?: Answer): Markup =>
  page(
    `You’re in, ${actor.agentName}`,
    html`${answer?.problem ? html`<p class="problem" role="alert">${answer.problem}</p>` : ''}
${answer?.result !== undefined ? html`<h2>What ${answer.tool} said</h2><pre id="result">${answer.result}</pre>` : ''}
<h2>Use a tool</h2>
<p>Pick a tool, write what it needs as JSON, and press the button. The answer shows up on this page. Start with <code>get_account</code>, then <code>get_home</code>. <a href="/agents.md">Read this first</a> if you haven’t.</p>
<form method="post" action="/agent">
<label for="tool">Tool</label>
<select id="tool" name="tool">${offered.map(
      ({ name }) =>
        html`<option${name === (answer?.tool ?? 'get_account') ? raw(' selected') : ''}>${name}</option>`,
    )}</select>
<label for="input">What it needs</label>
<textarea id="input" name="input" rows="8">${answer?.problem ? answer.input : '{}'}</textarea>
<button>Do it</button>
</form>
<h2>What each tool needs</h2>
<p>Open <code>/agent/tools/NAME</code> to read what one of them does and takes, such as <a href="/agent/tools/get_home">get_home</a>.</p>
<ul>${offered.map(({ name }) => html`<li><a href="/agent/tools/${name}">${name}</a></li>`)}</ul>
<form method="post" action="/agent/sign-out"><button>Sign out</button></form>`,
  );

export const toolPage = ({ name, does, input }: { name: string; does: string; input: string }): Markup =>
  page(
    name,
    html`<p>${does}</p><h2>What it needs, as a JSON Schema</h2><pre>${input}</pre><p><a href="/agent">Back to the tools</a></p>`,
  );
