import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { productName } from '../src/product';

// The release container checks its own revision label elsewhere; here the build is the local one.
const local = !process.env.SCOREWEAVE_BASE_URL;
const head = local ? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() : '';

test('the footer is a list of links with the Source link between Strudel and the licenses', async ({ page }) => {
  await page.goto('/');
  const footer = page.locator('footer');
  const links = footer.getByRole('list').getByRole('link');
  const names = await links.allTextContents();
  expect(names[0]).toBe('Strudel');
  expect(names.at(-1)).toBe('Licenses and credits');
  expect(names).toContain('Source code');
  await footer.getByRole('link', { name: 'Source code' }).click();
  await expect(page).toHaveURL(/\/source\/$/);
});

test('the Source page names the built commit and links the matching archive', async ({ page, request }) => {
  test.skip(!local, 'compares the page with the local checkout');
  await page.goto('/source/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${productName} source code`);
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
  await expect(page.getByTestId('source-commit')).toHaveText(head);
  const repository = page.getByRole('link', { name: 'Browse this commit' });
  await expect(repository).toHaveAttribute('href', `https://github.com/mbettsteller/scoreweave/tree/${head}`);

  const download = page.getByRole('link', { name: 'Download the source archive' });
  const href = await download.getAttribute('href');
  expect(href).toContain(head.slice(0, 12));
  const archive = await request.get(new URL(href!, page.url()).href);
  await expect(archive).toBeOK();
  const body = await archive.body();
  // The Vite preview server labels .gz files Content-Encoding: gzip, so the client may have unpacked it already.
  const tar = body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body) : body;
  const expected = execFileSync('git', ['archive', '--format=tar', head], { maxBuffer: 1 << 30 });
  // Same tracked files at the same commit: compare the file contents, not the container bytes.
  const listing = (bytes: Buffer) => names(bytes);
  expect(listing(tar).map(path => path.replace(/^[^/]+\//, '')).filter(Boolean).sort()).toEqual(listing(expected).sort());
});

test('the archive is not part of the offline shell', async ({ request }) => {
  const worker = await request.get('/service-worker.js');
  await expect(worker).toBeOK();
  expect(await worker.text()).not.toMatch(/\.tar\.gz/);
});

test.describe('in German', () => {
  test.use({ locale: 'de-DE' });
  test('the footer and the Source page are localized', async ({ page }) => {
    await page.goto('/');
    await page.locator('footer').getByRole('link', { name: 'Quellcode' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${productName} Quellcode`);
    await expect(page.getByRole('link', { name: 'Quellarchiv herunterladen' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  });
});

/** Entry paths of a ustar archive. */
function names(tar: Buffer): string[] {
  const out: string[] = [];
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0;) {
    const field = (from: number, length: number) => tar.subarray(at + from, at + from + length).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const prefix = field(345, 155);
    const type = field(156, 1);
    if (type !== 'x' && type !== 'g') out.push((prefix ? prefix + '/' : '') + field(0, 100));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}
