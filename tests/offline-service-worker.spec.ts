import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { pcmWav } from '../src/wav';
import { firstVisitKey } from './first-visit';
import { openLearningEditor } from './navigation';
import { offlineTest } from './offline-preview';
import { observeOutput } from './web-audio';

offlineTest.use({ serviceWorkers: 'allow' });

async function waitForController(page: Page) {
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker?.controller))).toBe(true);
}

offlineTest('opens Backstage and the code editor after an offline reload', async ({ offlinePreview, page }) => {
  await page.goto(offlinePreview.url('/'));
  await expect(page.getByRole('button', { name: 'Record my voice' })).toBeVisible();
  await waitForController(page);

  await offlinePreview.setOffline(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Record my voice' })).toBeVisible();
  const editor = await openLearningEditor(page);
  await expect(editor.locator('.cm-content')).toBeVisible();
  await expect(editor.locator('.cm-content')).toContainText('note(');
});

offlineTest('opens the Source page at /source/ after going offline', async ({ offlinePreview, page }) => {
  await page.goto(offlinePreview.url('/'));
  await waitForController(page);
  await offlinePreview.setOffline(true);
  await page.goto(offlinePreview.url('/source/'));
  await expect(page.locator('body')).toContainText(/source/i);
  await expect(page.getByRole('heading').first()).toBeVisible();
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

const soundTest = offlineTest.extend<{ soundWorker: void }>({
  soundWorker: async ({ browserName, offlinePreview, page }, use) => {
    const dist = fileURLToPath(new URL('../dist/', import.meta.url));
    const directory = await mkdtemp(join(dist, 'offline-sound-fixture-'));
    try {
      const built = await readFile(join(dist, 'service-worker.js'), 'utf8');
      const worker = built.slice(built.indexOf('\n') + 1);
      // Firefox's context offline emulation leaves the worker's own network fetch online.
      // Simulate that transport failure within an isolated scope, with the real worker logic.
      const simulatedCut = browserName === 'webkit' ? '' : `
const networkFetch = self.fetch.bind(self);
self.fetch = (request, options) => {
  if (request instanceof Request && request.headers.has('X-Test-Network-Cut')) {
    return Promise.reject(new TypeError('Mocked network outage'));
  }
  return networkFetch(request, options);
};
`;
      await writeFile(join(directory, 'service-worker.js'), `
const offlineBuild = { revision: 'test', assets: ['index.html'] };
${simulatedCut}
${worker}`);
      await writeFile(join(directory, 'index.html'), `<!doctype html><meta charset="utf-8">
<script>navigator.serviceWorker.register('./service-worker.js')</script>`);
      await page.goto(offlinePreview.url(`/${basename(directory)}/`));
      await waitForController(page);
      await use();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
});

async function serveOfflineSound() {
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  const soundMap = '/sounds/raw.githubusercontent.com/scoreweave-test/offline-fixture/main';
  const mapPath = `${soundMap}/strudel.json`;
  const samplePath = `${soundMap}/probe.wav`;
  const frequency = 660;
  const sampleRate = 44_100;
  const frames = Float32Array.from({ length: sampleRate / 4 }, (_, index) =>
    0.3 * Math.sin(2 * Math.PI * frequency * index / sampleRate));
  const wav = Buffer.from(await pcmWav(frames, sampleRate).arrayBuffer());
  const contentTypes: Record<string, string> = {
    '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
    '.wav': 'audio/wav', '.woff2': 'font/woff2',
  };
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    response.setHeader('Cache-Control', 'no-store');
    const file = path === '/' ? 'index.html' : path.slice(1);
    response.setHeader('Content-Type', contentTypes[extname(file)] ?? 'application/octet-stream');
    try {
      if (path === mapPath) response.end(JSON.stringify({ offline_probe: 'probe.wav' }));
      else if (path === samplePath) response.end(wav);
      else response.end(await readFile(join(dist, file)));
    } catch {
      response.writeHead(404).end();
    }
  });
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a loopback HTTP listener.');

  function disconnect() {
    return new Promise<void>(resolve => {
      if (!server.listening) return resolve();
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }
  return { origin: `http://127.0.0.1:${address.port}`, frequency, mapPath, samplePath, disconnect };
}

test.describe('same-origin sound route', () => {
  test.skip(Boolean(process.env.SCOREWEAVE_BASE_URL), 'Uses temporary sound fixtures served by local Vite preview.');

  test('plays a routed sound from the service worker through the editor after an offline reload', async ({ context, page }) => {
    await observeOutput(page);
    await page.addInitScript(key => localStorage.setItem(key, '1'), firstVisitKey);
    const outsideRequests: string[] = [];
    await context.route(/^https:\/\//, route => {
      outsideRequests.push(route.request().url());
      return route.abort();
    });
    const { origin, frequency, mapPath, samplePath, disconnect } = await serveOfflineSound();
    const code = ['setcpm(120)', "await samples('github:scoreweave-test/offline-fixture')", '$: s("offline_probe*2")'];
    const play = /^(Play|Abspielen)$/;
    const expectTone = () => expect.poll(() => page.evaluate(() => window.outputPitch!(-50)), {
      intervals: [20, 40], timeout: 8000,
    }).toBeCloseTo(frequency, -1);

    try {
      await page.goto(origin);
      await waitForController(page);
      const onlineEditor = await openLearningEditor(page);
      await onlineEditor.getByRole('textbox').press('Control+a');
      await page.keyboard.insertText(code.join('\n'));
      await onlineEditor.getByRole('button', { name: play }).click();
      await expectTone();
      await onlineEditor.getByRole('button', { name: /^(Stop|Stopp)$/ }).click();
      await expect.poll(() => page.evaluate(async paths => {
        const responses = await Promise.all(paths.map(path => caches.match(path)));
        return responses.every(response => response?.ok);
      }, [mapPath, samplePath])).toBe(true);

      // Stop the actual listener so navigation and worker fetches lose the network on every engine.
      await disconnect();
      await page.reload();
      await waitForController(page);
      const offlineEditor = await openLearningEditor(page);
      await expect(offlineEditor.locator('.cm-line')).toHaveText(code);
      const [offlineReply] = await Promise.all([
        page.waitForResponse(response => response.url() === new URL(samplePath, origin).href),
        offlineEditor.getByRole('button', { name: play }).click(),
      ]);
      expect(offlineReply.status()).toBe(200);
      expect(offlineReply.fromServiceWorker()).toBe(true);
      await expectTone();
      expect(outsideRequests).toEqual([]);
    } finally {
      await disconnect();
    }
  });

  soundTest('a range response cannot replace a complete cached sound', async ({ offlinePreview, page, soundWorker }) => {
    const fixture = sampleFixture();
    try {
      await fixture.write();
      expect(await fetchSound(page, fixture.path, { range: 'bytes=0-3' })).toMatchObject({ status: 206, length: 4, prefix: 'RIFF' });
      await offlinePreview.setOffline(true);
      expect(await fetchSound(page, fixture.path, { cutNetwork: true })).toMatchObject({ status: 503, needsNetwork: 'needs-network' });

      await offlinePreview.setOffline(false);
      expect(await fetchSound(page, fixture.path)).toMatchObject({ status: 200, length: 556 });
      await offlinePreview.setOffline(true);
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

  soundTest('reports an offline miss to the requesting tab and leaves HTTP failures uncached', async ({ offlinePreview, page, soundWorker }) => {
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
      await offlinePreview.setOffline(true);
      expect(await fetchSound(page, missing, { cutNetwork: true })).toMatchObject({ status: 503, needsNetwork: 'needs-network' });
      await expect(page.locator('body')).toHaveAttribute('data-sound-needs-network', new URL(missing, page.url()).href);
    } finally {
      await fixture.remove();
    }
  });
});

soundTest('enforces the sound cache entry cap and expiry', async ({ offlinePreview, page, soundWorker }) => {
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

    await offlinePreview.setOffline(true);
    expect(await fetchSound(page, `${fixture.path}?variant=oldest`, { cutNetwork: true })).toMatchObject({ status: 503, needsNetwork: 'needs-network' });
    expect(await fetchSound(page, `${fixture.path}?variant=expired`, { cutNetwork: true })).toMatchObject({ status: 503, needsNetwork: 'needs-network' });
    for (const path of paths) expect(await fetchSound(page, path)).toMatchObject({ status: 200, length: 556 });
  } finally {
    await fixture.remove();
  }
});
