// The production build defines offlineBuild with the shell's revision and asset paths.
const scope = new URL(self.registration.scope);
const index = new URL('index.html', scope);
const sourceDir = new URL('source/', scope);
const sourcePage = new URL('source/index.html', scope);
const assetRoot = new URL('assets/', scope).href;
const shellPrefix = `scoreweave-shell:${scope.pathname}:`;
const shellCache = shellPrefix + offlineBuild.revision;
const shellAssets = new Set(offlineBuild.assets.map(path => new URL(path, scope).href));
const soundCache = 'scoreweave-sounds-v1';
const soundCacheMaxEntries = 5000;
const soundCacheMaxAge = 30 * 24 * 60 * 60 * 1000;
const cachedAt = 'X-ScoreWeave-Cached-At';
const pendingSounds = new Map();
let soundWrites = Promise.resolve();

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(shellCache);
    // addAll commits the shell together. The old worker stays active if any download fails.
    try {
      await cache.addAll([...shellAssets].map(url => new Request(url, { cache: 'reload' })));
    } catch (error) {
      await caches.delete(shellCache);
      throw error;
    }
    await self.skipWaiting();
  })());
});

async function previousShells() {
  return (await caches.keys()).filter(name => name.startsWith(shellPrefix) && name !== shellCache);
}

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const previous = await previousShells();
    // Keep one previous release's assets for tabs still running that release's code.
    await Promise.all(previous.slice(0, -1).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function navigate(request, fallback = index) {
  try {
    return await fetch(request, { cache: 'no-store' });
  } catch (error) {
    const cached = await (await caches.open(shellCache)).match(fallback.href);
    if (cached) return cached;
    throw error;
  }
}

async function shellAsset(request) {
  // Static build files have one representation. Use the same key as the precache,
  // including when the module request carries an Origin header that the install fetch lacked.
  const cached = await (await caches.open(shellCache)).match(request.url);
  if (cached) return cached;
  if (request.url.startsWith(assetRoot)) {
    const previous = (await previousShells()).at(-1);
    if (previous) {
      const previousAsset = await (await caches.open(previous)).match(request.url);
      if (previousAsset) return previousAsset;
    }
  }
  return fetch(request);
}

function writeSoundCache(write) {
  // Serialize mutations so parallel downloads respect the same cap.
  soundWrites = soundWrites.then(write).catch(() => {
    // Storage can be full or disabled. Network responses are still usable.
  });
  return soundWrites;
}

function isFreshSound(response) {
  return Date.now() - Number(response.headers.get(cachedAt)) < soundCacheMaxAge;
}

function rememberSound(cache, url, response) {
  const headers = new Headers(response.headers);
  headers.set(cachedAt, String(Date.now()));
  // Fetch has already decoded any transfer compression on the response body.
  if (headers.has('Content-Encoding')) {
    headers.delete('Content-Encoding');
    headers.delete('Content-Length');
  }
  const entry = new Response(response.body, { headers });
  const write = writeSoundCache(async () => {
    await cache.put(url, entry);
    // Cache.keys() is in insertion order, with the oldest downloads first.
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, -soundCacheMaxEntries).map(request => cache.delete(request)));
  });
  pendingSounds.set(url, write);
  return write.then(() => {
    if (pendingSounds.get(url) === write) pendingSounds.delete(url);
  });
}

async function rangeResponse(cached, bounds) {
  const body = await cached.blob();
  const size = body.size;
  const [, first, last] = bounds;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  if (start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  const headers = new Headers(cached.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

async function soundResponse(event) {
  const { request } = event;
  const cache = await caches.open(soundCache).catch(() => undefined);
  const range = request.headers.get('Range');
  // An immediate repeat, including a range request, can use the write already in progress.
  await pendingSounds.get(request.url);
  const cached = await cache?.match(request.url).catch(() => undefined);
  if (cached && isFreshSound(cached)) {
    if (request.method === 'HEAD') return new Response(null, { headers: cached.headers });
    if (range === null) return cached;
    const bounds = /^bytes=(\d*)-(\d*)$/i.exec(range);
    if (bounds && (bounds[1] || bounds[2]) && !request.headers.has('If-Range')) return rangeResponse(cached, bounds);
  } else if (cache && cached) {
    event.waitUntil(writeSoundCache(async () => {
      const entry = await cache.match(request.url);
      if (entry && !isFreshSound(entry)) await cache.delete(request.url);
    }));
  }
  try {
    const response = await fetch(request, { redirect: 'error' });
    if (cache && response.status === 200 && request.method === 'GET' && range === null) {
      event.waitUntil(rememberSound(cache, request.url, response.clone()));
    }
    return response;
  } catch {
    const client = await self.clients.get(event.clientId);
    client?.postMessage({ type: 'scoreweave:sound-needs-network', url: request.url });
    return Response.json({ reason: 'needs-network' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'X-ScoreWeave-Sound-Status': 'needs-network' },
    });
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== scope.origin) return;
  if (url.pathname.startsWith('/sounds/') && (request.method === 'GET' || request.method === 'HEAD')) {
    event.respondWith(soundResponse(event));
    return;
  }
  if (request.method !== 'GET' || request.headers.has('Range')) return;
  if (request.mode === 'navigate' && (url.pathname === scope.pathname || url.pathname === index.pathname)) {
    event.respondWith(navigate(request));
  } else if (request.mode === 'navigate' && url.pathname === sourceDir.pathname) {
    event.respondWith(navigate(request, sourcePage));
  } else if (shellAssets.has(url.href) || url.href.startsWith(assetRoot)) {
    event.respondWith(shellAsset(request));
  }
});
