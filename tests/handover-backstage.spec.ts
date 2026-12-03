import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';
import { drumMeasureDuration } from '../src/drum-loop';
import { installVoiceMicrophone } from './voice-microphone';
import { expectSilentOutput, observeOutput } from './web-audio';

const root = fileURLToPath(new URL('../', import.meta.url));
const fixturePath = '/__backstage-handover/';
let bundle: string;
let html: string;

test.beforeAll(async () => {
  bundle = await mkdtemp(join(tmpdir(), 'scoreweave-handover-fixture-'));
  const index = await readFile(join(root, 'index.html'), 'utf8');
  html = index.replace(
    '<script type="module" src="/src/main.ts"></script>',
    `<button id="start-fixture">Open with a beat</button><script type="module" src="${fixturePath}fixture.js"></script>`,
  );
  await build({
    root,
    // AudioWorklet fetches bypass page routing. Use the preview's shared asset URLs.
    base: '/',
    publicDir: false,
    logLevel: 'error',
    build: {
      outDir: bundle,
      rollupOptions: {
        input: join(root, 'tests/handover-backstage-fixture.ts'),
        output: { entryFileNames: 'fixture.js' },
      },
    },
  });
});

test.afterAll(async () => {
  if (bundle) await rm(bundle, { recursive: true, force: true });
});

async function openWithBeat(page: Page, measures = 0) {
  await observeOutput(page);
  await page.route(`**${fixturePath}**`, async route => {
    const file = new URL(route.request().url()).pathname.slice(fixturePath.length);
    if (file) await route.fulfill({ path: join(bundle, file) });
    else await route.fulfill({ contentType: 'text/html', body: html });
  });
  await page.goto(`${fixturePath}?measures=${measures}`);
  await page.getByRole('button', { name: 'Open with a beat' }).click();
}

const stopName = { name: 'Stop', exact: true } as const;

test('Record silences the inherited beat before capturing and plays the Voice Sound afterwards', async ({ page }) => {
  await installVoiceMicrophone(page);
  await openWithBeat(page);
  await expect(page.getByRole('button', stopName)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.outputLevel!())).toBeGreaterThan(0.1);

  await page.getByRole('button', { name: 'Record my voice' }).click();
  await expect(page.getByRole('status')).toHaveText('Recording… 2');
  await expectSilentOutput(page, 600);
  expect(await page.evaluate(() => window.handoverFixture.timing().immediateStops)).toBe(1);
  await expect(page.getByRole('heading', { name: 'Your voice on the beat' })).toBeVisible();
  await expect(page.locator('#backstage-score [data-active][data-note]')).toBeVisible();
});

test('Marimba starts both Backstage sources when the inherited beat ends', async ({ page }) => {
  await openWithBeat(page);
  await expect(page.getByRole('button', stopName)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.outputLevelNear!(880))).toBeGreaterThan(-30);
  await page.getByRole('button', { name: 'Play with marimba' }).click();
  await expect.poll(() => page.evaluate(() => window.handoverFixture.timing().sourceStarts.length)).toBe(2);

  const { startTime, cutoffs, sourceStarts, immediateStops } = await page.evaluate(() => window.handoverFixture.timing());
  expect(cutoffs).toHaveLength(2);
  expect(cutoffs[1] - startTime).toBeCloseTo(2.142857142857, 9);
  expect(sourceStarts).toEqual([cutoffs[1], cutoffs[1]]);
  expect(immediateStops).toBe(0);
  await expect(page.locator('#backstage-score [data-active][data-note]')).toBeVisible();
  await expect(page.getByRole('button', stopName)).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => window.outputLevelNear!(880))).toBeLessThan(-40);
  await expect.poll(() => page.evaluate(() => window.outputLevel!())).toBeGreaterThan(0.03);
});

async function prepareMarimbaAt(page: Page, openAt: number, readyAt: number) {
  await openWithBeat(page, openAt);
  await page.evaluate(() => window.handoverFixture.holdNextResume());
  await page.getByRole('button', { name: 'Play with marimba' }).click();
  await expect(page.locator('#backstage')).toHaveAttribute('data-phase', 'starting');
  await expect.poll(() => page.evaluate(() => {
    const { renderTime, startTime } = window.handoverFixture.timing();
    return renderTime - startTime;
  }), { intervals: [20] }).toBeGreaterThan(readyAt * drumMeasureDuration);
  await page.evaluate(() => window.handoverFixture.finishResume());
}

for (const { openAt, readyAt, measure } of [
  { openAt: 0.3, readyAt: 0.8, measure: 1 },
  { openAt: 0.6, readyAt: 1.15, measure: 2 },
  { openAt: 7.3, readyAt: 7.8, measure: 8 },
]) {
  test(`delayed Marimba starts on the first reachable downbeat (measure ${measure})`, async ({ page }) => {
    await prepareMarimbaAt(page, openAt, readyAt);
    await expect.poll(() => page.evaluate(() => window.handoverFixture.timing().sourceStarts.length)).toBe(2);
    const { startTime, cutoffs, sourceStarts } = await page.evaluate(() => window.handoverFixture.timing());
    const downbeat = startTime + measure * drumMeasureDuration;
    expect(sourceStarts).toEqual([downbeat, downbeat]);
    expect(cutoffs.at(-1)).toBe(downbeat);
    await expect(page.locator('#backstage')).toHaveAttribute('data-phase', 'playing');
  });
}

test('expiry wins when Marimba is still preparing on the final downbeat', async ({ page }) => {
  await prepareMarimbaAt(page, 7.6, 8.15);
  await expect(page.getByRole('button', stopName)).toBeHidden();
  await expectSilentOutput(page, 450);
  const { startTime, cutoffs, sourceStarts } = await page.evaluate(() => window.handoverFixture.timing());
  expect(cutoffs).toEqual([startTime + 8 * drumMeasureDuration]);
  expect(sourceStarts).toEqual([]);
  await expect(page.getByRole('button', { name: 'Record my voice' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play with marimba' })).toBeEnabled();
});

test('a fresh handover uses the opening drums after an earlier visit played without drums', async ({ page }) => {
  await openWithBeat(page);
  const marimba = page.getByRole('button', { name: 'Play with marimba' });
  await marimba.click();
  await page.getByRole('radio', { name: 'No drums' }).check();
  await page.getByRole('button', { name: 'Code', exact: true }).click();

  await page.getByRole('button', { name: 'Open with a beat' }).click();
  await marimba.click();
  await expect(page.getByRole('radio', { name: 'Opening drums' })).toBeChecked();
});

test('Stop silences the inherited beat and leaves Record and Marimba available', async ({ page }) => {
  await openWithBeat(page);
  await page.getByRole('button', stopName).click();
  await expect(page.getByRole('button', stopName)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Record my voice' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play with marimba' })).toBeVisible();
  await expectSilentOutput(page, 500);
});

test('the inherited beat ends on its eighth measure', async ({ page }) => {
  await openWithBeat(page, 7.5);
  await expect(page.getByRole('button', stopName)).toBeVisible();
  const { startTime, cutoffs } = await page.evaluate(() => window.handoverFixture.timing());
  expect(cutoffs).toHaveLength(1);
  expect(cutoffs[0] - startTime).toBeCloseTo(17.142857142857, 9);
  await expect(page.getByRole('button', stopName)).toBeHidden();
  await expectSilentOutput(page, 300);
});

for (const name of ['Code', 'Stop']) {
  test(`${name} stops the inherited beat and cancels queued Marimba`, async ({ page }) => {
    await openWithBeat(page);
    await page.getByRole('button', { name: 'Play with marimba' }).click();
    await expect.poll(() => page.evaluate(() => window.handoverFixture.timing().sourceStarts.length)).toBe(2);
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('button', stopName)).toBeHidden();
    await expectSilentOutput(page, 2500);
  });
}
