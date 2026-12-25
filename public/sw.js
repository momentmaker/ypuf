// Lets ypuf open with no signal, so that a receipt can still be taken. It keeps the empty page and its scripts,
// never anybody's records: those come from /api, which this leaves alone. src/client/offline.ts turns it on.
const SHELL = 'ypuf-shell';
const PAGE = '/';
/** The same as in src/server/app.ts: what the server answers itself, and files, which have an ending. */
const NOT_A_PAGE = /^\/(api|mcp|agent|\.well-known)(\/|$)|\.\w+$/;
/** Pages, scripts, and styles name the files they need, such as /assets/App-1a2b.js, or ./App-1a2b.js beside it. */
const ASSET = /(?:assets|\.)\/([\w.-]+-[\w-]{8}\.(?:js|css|woff2))/g;
const HAS_NAMES = /\.(js|css)$/;
/** A page asks for its scripts with other headers than we do, and the answer is the same. */
const HOWEVER_ASKED = { ignoreVary: true };
/** One bar of signal can take a minute to fail. */
const MOST_PATIENCE_MS = 5000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([self.clients.claim(), fetch(PAGE).then(keepVersion).catch(console.warn)]));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  if (request.mode === 'navigate' && !NOT_A_PAGE.test(pathname)) event.respondWith(openPage(event));
  else if (pathname.startsWith('/assets/')) event.respondWith(openAsset(request));
});

async function openPage(event) {
  const kept = await findKept(PAGE);
  const fromServer = fetch(event.request);
  // The person doesn't wait for this, and nothing that goes wrong here is their problem.
  event.waitUntil(fromServer.then((response) => keepVersion(response.clone())).catch(console.warn));
  if (!kept) return fromServer;
  const givenUp = new Promise((resolve) => setTimeout(() => resolve(kept), MOST_PATIENCE_MS));
  return Promise.race([fromServer.catch(() => kept), givenUp]);
}

/** Their names change with what is in them, so one that is here is right. */
async function openAsset(request) {
  return (await findKept(request)) ?? fetch(request);
}

const findKept = (asked) =>
  caches
    .open(SHELL)
    .then((shell) => shell.match(asked, HOWEVER_ASKED))
    .catch(() => undefined);

/**
 * Keeps a page once all of its files are here, and only then lets go of the version before it. So whatever is kept
 * always opens, even when the signal goes away in the middle.
 */
async function keepVersion(page) {
  if (!page.ok || page.redirected) return;
  const shell = await caches.open(SHELL);
  const html = await page.clone().text();
  const files = new Set();
  const waiting = namesIn(html);
  while (waiting.length > 0) {
    const file = waiting.pop();
    if (files.has(file)) continue;
    files.add(file);
    let response = await shell.match(file, HOWEVER_ASKED);
    if (!response) {
      response = await fetch(file);
      if (!response.ok) throw new Error(`${file} answered ${response.status}`);
      await shell.put(file, response.clone());
    }
    if (HAS_NAMES.test(file)) waiting.push(...namesIn(await response.text()));
  }
  await shell.put(PAGE, page);
  for (const old of await shell.keys()) {
    const { pathname } = new URL(old.url);
    if (pathname !== PAGE && !files.has(pathname)) await shell.delete(old);
  }
}

/** Drawing a PDF takes a lot of code, and can wait for a signal. */
const CAN_WAIT = /^pdf-/;

const namesIn = (text) =>
  [...text.matchAll(ASSET)].filter(([, name]) => !CAN_WAIT.test(name)).map(([, name]) => `/assets/${name}`);
