import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { pcmWav } from '../src/wav';
import { openLearningEditor } from './navigation';

test.use({ serviceWorkers: 'allow' });

async function waitForController(page: Page) {
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker?.controller))).toBe(true);
}

test('opens Backstage and the code editor after an offline reload', async ({ context, page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Record my voice' })).toBeVisible();
  await waitForController(page);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Record my voice' })).toBeVisible();
  const editor = await openLearningEditor(page);
  await expect(editor.locator('.cm-content')).toBeVisible();
  await expect(editor.locator('.cm-content')).toContainText('note(');
});

function sampleFixture() {
  const path = `/sounds/strudel.b-cdn.net/scoreweave-offline-${randomUUID()}.wav`;
  const file = new URL(`../dist${path}`, import.meta.url);
  return {
    path,
    async write() {
      await mkdir(fileURLToPath(new URL('.', file)), { recursive: true });
      const frames = Float32Array.from({ length: 256 }, (_, i) => 0.25 * Math.sin(i / 4));
      await writeFile(file, new Uint8Array(await pcmWav(frames, 8000).arrayBuffer()));
    },
    async remove() { await rm(file, { force: true }); },
  };
}

async function renderSound(page: Page, path: string) {
  return page.evaluate(async path => {
    const response = await fetch(path, { headers: { Accept: 'audio/wav' } });
    if (!response.ok) return { status: response.status, peak: 0 };
    const audio = new OfflineAudioContext(1, 256, 8000);
    const source = audio.createBufferSource();
    source.buffer = await audio.decodeAudioData(await response.arrayBuffer());
    source.connect(audio.destination);
    source.start();
    const output = await audio.startRendering();
    return { status: response.status, peak: Math.max(...output.getChannelData(0)) };
  }, path);
}

async function fetchSound(page: Page, path: string, { range, cutNetwork = false }: { range?: string; cutNetwork?: boolean } = {}) {
  return page.evaluate(async ({ path, range, cutNetwork }) => {
    const headers = new Headers({ Accept: 'audio/wav' });
    if (range) headers.set('Range', range);
    if (cutNetwork) headers.set('X-Test-Network-Cut', '1');
    const response = await fetch(path, { headers });
    const body = await response.arrayBuffer();
    return {
      status: response.status,
      length: body.byteLength,
      range: response.headers.get('Content-Range'),
      needsNetwork: response.headers.get('X-ScoreWeave-Sound-Status'),
      prefix: new TextDecoder().decode(body.slice(0, 4)),
    };
  }, { path, range, cutNetwork });
}

const soundTest = test.extend<{ soundWorker: void }>({
  soundWorker: async ({ page }, use) => {
    const dist = fileURLToPath(new URL('../dist/', import.meta.url));
    const directory = await mkdtemp(join(dist, 'offline-sound-fixture-'));
    try {
      const built = await readFile(join(dist, 'service-worker.js'), 'utf8');
      const worker = built.slice(built.indexOf('\n') + 1);
      // Firefox's context offline emulation leaves the worker's own network fetch online.
      // Simulate that transport failure within an isolated scope, with the real worker logic.
      await writeFile(join(directory, 'service-worker.js'), `
const offlineBuild = { revision: 'test', assets: ['index.html'] };
const networkFetch = self.fetch.bind(self);
self.fetch = (request, options) => {
  if (request instanceof Request && request.headers.has('X-Test-Network-Cut')) {
    return Promise.reject(new TypeError('Mocked network outage'));
  }
  return networkFetch(request, options);
};
${worker}`);
      await writeFile(join(directory, 'index.html'), `<!doctype html><meta charset="utf-8">
<script>navigator.serviceWorker.register('./service-worker.js')</script>`);
      await page.goto(`/${basename(directory)}/`);
      await waitForController(page);
      await use();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
});

test.describe('same-origin sound route', () => {
  test.skip(Boolean(process.env.SCOREWEAVE_BASE_URL), 'Uses temporary sound fixtures served by local Vite preview.');

  test('renders a sound played online after a reload with the network cut', async ({ context, page, baseURL }) => {
    const fixture = sampleFixture();
    const outsideRequests: string[] = [];
    context.on('request', request => {
      const url = new URL(request.url());
      if (/^https?:$/.test(url.protocol) && url.origin !== new URL(baseURL!).origin) outsideRequests.push(url.href);
    });
    try {
      await fixture.write();
      await page.goto('/');
      await waitForController(page);
      const online = await renderSound(page, `${fixture.path}?variant=played`);
      expect(online.status).toBe(200);
      expect(online.peak).toBeGreaterThan(0.20);

      await fixture.remove();
      expect(await renderSound(page, `${fixture.path}?variant=played`)).toEqual(online);
      await context.setOffline(true);
      await page.reload();
      const offlineReply = page.waitForResponse(response => response.url().endsWith(`${fixture.path}?variant=played`));
      expect(await renderSound(page, `${fixture.path}?variant=played`)).toEqual(online);
      expect((await offlineReply).fromServiceWorker()).toBe(true);
      expect(outsideRequests).toEqual([]);
    } finally {
      await fixture.remove();
    }
  });

  soundTest('a range response cannot replace a complete cached sound', async ({ context, page, soundWorker }) => {
    const fixture = sampleFixture();
    try {
      await fixture.write();
      expect(await fetchSound(page, fixture.path, { range: 'bytes=0-3' })).toMatchObject({ status: 206, length: 4, prefix: 'RIFF' });
      await context.setOffline(true);
      expect(await fetchSound(page, fixture.path, { cutNetwork: true })).toMatchObject({ status: 503, needsNetwork: 'needs-network' });

      await context.setOffline(false);
      expect(await fetchSound(page, fixture.path)).toMatchObject({ status: 200, length: 556 });
      await context.setOffline(true);
      expect(await fetchSound(page, fixture.path, { range: 'bytes=0-3', cutNetwork: true })).toMatchObject({
        status: 206, length: 4, range: 'bytes 0-3/556', prefix: 'RIFF',
      });
      expect(await fetchSound(page, fixture.path, { range: 'bytes=-4', cutNetwork: true })).toMatchObject({ status: 206, length: 4, range: 'bytes 552-555/556' });
      expect(await fetchSound(page, fixture.path, { range: 'bytes=600-', cutNetwork: true })).toMatchObject({ status: 416, range: 'bytes */556' });
      expect(await fetchSound(page, fixture.path, { cutNetwork: true })).toMatchObject({ status: 200, length: 556 });
      const head = await page.evaluate(async path => {
        const response = await fetch(path, { method: 'HEAD', headers: { 'X-Test-Network-Cut': '1' } });
        return { status: response.status, size: response.headers.get('Content-Length'), body: await response.text() };
      }, fixture.path);
      expect(head).toEqual({ status: 200, size: '556', body: '' });
    } finally {
      await fixture.remove();
    }
  });

  soundTest('reports an offline miss to the requesting tab and leaves HTTP failures uncached', async ({ context, page, soundWorker }) => {
    const fixture = sampleFixture();
    try {
      expect(await fetchSound(page, fixture.path)).toMatchObject({ status: 404, needsNetwork: null });
      await fixture.write();
      expect(await fetchSound(page, fixture.path)).toMatchObject({ status: 200, length: 556 });

      const missing = `${fixture.path}?variant=never-played`;
      await page.evaluate(() => {
        navigator.serviceWorker.addEventListener('message', event => {
          if (event.data?.type === 'scoreweave:sound-needs-network') document.body.dataset.soundNeedsNetwork = event.data.url;
        });
      });
      await context.setOffline(true);
      expect(await fetchSound(page, missing, { cutNetwork: true })).toMatchObject({ status: 503, needsNetwork: 'needs-network' });
      await expect(page.locator('body')).toHaveAttribute('data-sound-needs-network', new URL(missing, page.url()).href);
    } finally {
      await fixture.remove();
    }
  });
});

soundTest('enforces the sound cache entry cap and expiry', async ({ context, page, soundWorker }) => {
  test.skip(Boolean(process.env.SCOREWEAVE_BASE_URL), 'Uses temporary sound fixtures served by local Vite preview.');
  test.setTimeout(90_000);
  const fixture = sampleFixture();
  try {
    await fixture.write();
    // Seed cache history in batches to test the production limits without 5,000 network downloads.
    await page.evaluate(async path => {
      const cache = await caches.open('scoreweave-sounds-v1');
      const now = Date.now();
      const headers = { 'X-ScoreWeave-Cached-At': String(now) };
      await cache.put(`${path}?variant=oldest`, new Response('oldest', { headers }));
      await cache.put(`${path}?variant=expired`, new Response('stale', {
        headers: { 'X-ScoreWeave-Cached-At': String(now - 31 * 24 * 60 * 60 * 1000) },
      }));
      for (let first = 0; first < 4997; first += 100) {
        const entries = Array.from({ length: Math.min(100, 4997 - first) }, (_, offset) =>
          cache.put(`${path}?history=${first + offset}`, new Response('cached sound', { headers })));
        await Promise.all(entries);
      }
    }, fixture.path);

    const paths = ['first', 'second'].map(variant => `${fixture.path}?variant=${variant}`);
    const warmed = await Promise.all(paths.map(path => fetchSound(page, path)));
    expect(warmed.map(response => response.status)).toEqual([200, 200]);
    await expect.poll(() => page.evaluate(async ({ path, paths }) => {
      const cache = await caches.open('scoreweave-sounds-v1');
      const keys = new Set((await cache.keys()).map(request => request.url));
      return { size: keys.size, oldest: keys.has(new URL(`${path}?variant=oldest`, location.href).href),
        recent: paths.every(path => keys.has(new URL(path, location.href).href)) };
    }, { path: fixture.path, paths }), { timeout: 15_000 }).toEqual({ size: 5000, oldest: false, recent: true });

    await context.setOffline(true);
    expect(await fetchSound(page, `${fixture.path}?variant=oldest`, { cutNetwork: true })).toMatchObject({ status: 503, needsNetwork: 'needs-network' });
    expect(await fetchSound(page, `${fixture.path}?variant=expired`, { cutNetwork: true })).toMatchObject({ status: 503, needsNetwork: 'needs-network' });
    for (const path of paths) expect(await fetchSound(page, path)).toMatchObject({ status: 200, length: 556 });
  } finally {
    await fixture.remove();
  }
});
