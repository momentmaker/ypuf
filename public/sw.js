// Lets ypuf open with no signal, so that a receipt can still be taken. It keeps the empty page and its scripts,
// never anybody's records: those come from /api, which this leaves alone. src/client/offline.ts turns it on.
const SHELL = 'ypuf-shell';
const PAGE = '/';
/** The same as in src/server/app.ts: what the server answers itself, and files, which have an ending. */
const NOT_A_PAGE = /^\/(api|mcp|agent|\.well-known)(\/|$)|\.\w+$/;
/** A page asks for its scripts with other headers than we do, and the answer is the same. */
const HOWEVER_ASKED = { ignoreVary: true };
/** One bar of signal can take a minute to fail. */
const MOST_PATIENCE_MS = 5000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  if (request.mode === 'navigate' && !NOT_A_PAGE.test(pathname)) event.respondWith(openPage(request));
  else if (pathname.startsWith('/assets/')) event.respondWith(openAsset(request));
});

async function openPage(request) {
  const shell = await caches.open(SHELL);
  const kept = await shell.match(PAGE, HOWEVER_ASKED);
  const fromServer = fetch(request).then(async (response) => {
    if (response.ok && !response.redirected) await keepPage(shell, response.clone());
    return response;
  });
  if (!kept) return fromServer;
  const givenUp = new Promise((resolve) => setTimeout(() => resolve(kept), MOST_PATIENCE_MS));
  return Promise.race([fromServer.catch(() => kept), givenUp]);
}

/** A new version has new scripts, so the old ones go. */
async function keepPage(shell, response) {
  const [before, now] = await Promise.all([
    shell.match(PAGE, HOWEVER_ASKED).then((kept) => kept?.text()),
    response.clone().text(),
  ]);
  if (before === now) return;
  await Promise.all((await shell.keys()).map((old) => shell.delete(old)));
  await shell.put(PAGE, response);
}

/** Their names change with what is in them, so one that is here is right. */
async function openAsset(request) {
  const shell = await caches.open(SHELL);
  const kept = await shell.match(request, HOWEVER_ASKED);
  if (kept) return kept;
  const response = await fetch(request);
  if (response.ok) await shell.put(request, response.clone());
  return response;
}
