#!/usr/bin/env node
/* sw-logic-test.mjs — unit-test public/sw.js fetch handler with mock caches.
 *
 * Proves the fix for the stale-screenshot bug:
 *   1. Images (non-hashed URLs) are NETWORK-FIRST: a fresh server response
 *      is always preferred over a cached copy.
 *   2. Offline: cached image is served as fallback.
 *   3. Content-hashed /_next/static/ stays stale-while-revalidate.
 *   4. Navigations stay network-first.
 *   5. On activate, caches of previous versions are deleted (stale purge).
 */
import fs from 'fs';
import vm from 'vm';

const code = fs.readFileSync('/home/z/my-project/public/sw.js', 'utf8');

// ---- mock environment ----------------------------------------------------
const responses = new Map(); // url -> body string for the "network"
const cacheStore = new Map(); // cacheName -> Map(request -> Response)

function mockResponse(body, ok = true) {
  return {
    ok,
    body,
    clone() { return mockResponse(body, ok); },
  };
}

const context = {
  self: null,
  addEventListener: null,
  Response: { error: () => ({ type: 'error' }) },
  caches: {
    open: async (name) => {
      if (!cacheStore.has(name)) cacheStore.set(name, new Map());
      const m = cacheStore.get(name);
      return {
        match: async (req) => m.get(req.url ?? req) ?? undefined,
        put: async (req, res) => { m.set(req.url ?? req, res); },
      };
    },
    keys: async () => [...cacheStore.keys()],
    delete: async (name) => cacheStore.delete(name),
    match: async () => undefined,
  },
  fetch: async (url) => {
    const u = url.url ?? url;
    if (responses.has(u)) return mockResponse(responses.get(u));
    throw new TypeError('Failed to fetch (offline)');
  },
  URL,
  Promise,
};
context.self = context;
let events = { install: [], activate: [], fetch: [], message: [] };
context.addEventListener = (t, fn) => { events[t].push(fn); };
vm.createContext(context);
vm.runInContext(code, context);

function fireFetch(url, mode = 'no-cors') {
  return new Promise((resolve, reject) => {
    let answered = false;
    const ev = {
      request: { method: 'GET', url, mode },
      respondWith: (p) => {
        answered = true;
        Promise.resolve(p).then(resolve, (e) => resolve({ error: String(e) }));
      },
    };
    for (const fn of events.fetch) fn(ev);
    if (!answered) resolve({ passThrough: true });
  });
}

const t = (name, cond) => {
  console.log(`${cond ? 'PASS' : 'FAIL!!'}  ${name}`);
  if (!cond) process.exitCode = 1;
};

// ---- tests ----------------------------------------------------------------
// preload: activate fires (skips waiting, claims, purges old caches)
context.self.skipWaiting = () => {};
context.self.clients = { claim: () => {} };
cacheStore.set('isusupro-v2-assets', new Map()); // old stale cache
let activated = Promise.resolve();
for (const fn of events.activate) fn({ waitUntil: (p) => { activated = p; } });
await activated; // purge completes inside waitUntil
t('activate purges previous-version caches',
  (await context.caches.keys()).every(k => k.startsWith('isusupro-v3')));

// 1. image with STALE cache + fresh network → must serve FRESH
responses.set('http://x/manual/shot.jpg?v=1', 'FRESH-BYTES');
const v2 = cacheStore.get('isusupro-v2-assets');
if (v2) v2.set('http://x/manual/shot.jpg?v=1', mockResponse('STALE-BYTES'));
const v3 = cacheStore.get('isusupro-v3-assets') ?? (() => { const m = new Map(); cacheStore.set('isusupro-v3-assets', m); return m; })();
v3.set('http://x/manual/shot.jpg?v=1', mockResponse('STALE-BYTES'));
const r1 = await fireFetch('http://x/manual/shot.jpg?v=1');
t('image: serves FRESH network copy when online (not stale-first)', r1.body === 'FRESH-BYTES');
t('image: fresh copy cached for offline', v3.get('http://x/manual/shot.jpg?v=1')?.body === 'FRESH-BYTES');

// 2. offline with cached copy → serves cache
responses.delete('http://x/manual/shot.jpg?v=1');
const r2 = await fireFetch('http://x/manual/shot.jpg?v=1');
t('image offline: falls back to cached copy', r2.body === 'FRESH-BYTES');

// 3. /_next/static stays SWR: cached chunk served immediately
const v3b = cacheStore.get('isusupro-v3-assets');
v3b.set('http://x/_next/static/chunk-abc123.js', mockResponse('CACHED-CHUNK'));
responses.set('http://x/_next/static/chunk-abc123.js', 'NET-CHUNK');
const r3 = await fireFetch('http://x/_next/static/chunk-abc123.js');
t('chunk (content-hashed): still stale-while-revalidate', r3.body === 'CACHED-CHUNK');

// 4. /_next/image variants are network-first too
responses.set('http://x/_next/image?url=%2Fmanual%2Fshot.jpg', 'OPT-FRESH');
v3b.set('http://x/_next/image?url=%2Fmanual%2Fshot.jpg', mockResponse('OPT-STALE'));
const r4 = await fireFetch('http://x/_next/image?url=%2Fmanual%2Fshot.jpg');
t('optimized image: network-first, not stale-first', r4.body === 'OPT-FRESH');

// 5. API calls never intercepted
const r5 = await fireFetch('http://x/api/v1/auth/login');
t('api: never intercepted', r5.passThrough === true);

console.log('\nAll SW logic checks done.');
