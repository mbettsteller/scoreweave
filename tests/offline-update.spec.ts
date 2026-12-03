import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import { build } from 'vite';
import { offlineTest } from './offline-preview';

offlineTest.use({ serviceWorkers: 'allow' });

offlineTest('the next visit uses an updated release, including after going offline', async ({ context, offlinePreview, page }) => {
  offlineTest.skip(Boolean(process.env.SCOREWEAVE_BASE_URL), 'Publishes two local builds under a temporary preview path.');
  offlineTest.setTimeout(90_000);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const name = `offline-update-${randomUUID()}`;
  const base = `/${name}/`;
  const served = join(root, 'dist', name);
  const cache = join(root, '.scratch');
  await mkdir(cache, { recursive: true });
  const staging = await mkdtemp(join(cache, 'offline-update-'));

  async function publish(version: string) {
    const outDir = join(staging, 'dist');
    await build({
      root, base, logLevel: 'silent', build: { outDir },
      plugins: [{
        name: 'mark-test-release',
        transformIndexHtml(html) {
          return html.replace('</head>', `<meta name="test-release" content="${version}">\n</head>`);
        },
      }],
    });
    await rm(served, { force: true, recursive: true });
    await rename(outDir, served);
  }

  try {
    await publish('A');
    await page.goto(offlinePreview.url(base));
    await expect(page.locator('meta[name="test-release"]')).toHaveAttribute('content', 'A');
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.evaluate(() => {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        document.documentElement.dataset.updated = 'true';
      }, { once: true });
    });

    await publish('B');
    const nextVisit = await context.newPage();
    await nextVisit.goto(offlinePreview.url(base));
    await expect(nextVisit.locator('meta[name="test-release"]')).toHaveAttribute('content', 'B');
    // The new worker activates while the first tab stays open on its existing document.
    await expect(page.locator('html')).toHaveAttribute('data-updated', 'true');
    await expect(page.locator('meta[name="test-release"]')).toHaveAttribute('content', 'A');

    await offlinePreview.setOffline(true);
    await nextVisit.reload();
    await expect(nextVisit.locator('meta[name="test-release"]')).toHaveAttribute('content', 'B');
    await expect(nextVisit.getByRole('button', { name: 'Record my voice' })).toBeVisible();
  } finally {
    await rm(served, { force: true, recursive: true });
    await rm(staging, { force: true, recursive: true });
  }
});
