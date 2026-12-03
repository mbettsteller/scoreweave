import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const source = [
  'setcpm(112/4)',
  '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()',
  '$: s("bd ~ sd ~, hh*8")',
].join('\n');

let script: string;
let styles: string;

test.beforeAll(async () => {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    // The injected browser bundle has no Node process global.
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL('./fixtures/drag-staff-harness.ts', import.meta.url)),
        formats: ['iife'],
        name: 'DragStaffHarness',
      },
    },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (!('output' in bundle)) throw new Error('The Staff Band harness must produce a bundle');
  const chunk = bundle.output.find(file => file.type === 'chunk');
  const css = bundle.output.find(file => file.type === 'asset' && file.fileName.endsWith('.css'));
  if (!chunk || css?.type !== 'asset') throw new Error('The Staff Band harness requires JavaScript and CSS');
  script = chunk.code;
  styles = String(css.source);
});

async function openHarness(page: Page, language: string, scrolling = false) {
  await page.route('**/drag-staff-harness*', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html lang="${language}">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>#band { margin: 0 16px; } pre { white-space: pre-wrap; } body { min-height: 120vh; }</style>
      <pre id="source"></pre><div id="band"></div>
    </html>`,
  }));
  await page.goto('/drag-staff-harness' + (scrolling ? '?scrolling' : ''));
  await page.locator('#source').evaluate((element, value) => { element.textContent = value; }, source);
  await page.addStyleTag({ content: styles });
  await page.addScriptTag({ content: script });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`touch in the ${colorScheme} Loom`, () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'Native touch drag input uses Chromium CDP');
    test.use({ colorScheme, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

    test('holds both measures and snaps a touch drag with a localized preview', async ({ page }) => {
      await openHarness(page, 'de-DE');
      const band = page.getByRole('group', { name: 'Notenband', exact: true });
      const measures = band.getByRole('group', { name: /^Takt [12]:/ });
      const controls = band.getByRole('button');
      await expect(measures).toHaveCount(2);
      await expect(controls).toHaveCount(8);

      for (const control of await controls.all()) {
        const bounds = (await control.boundingBox())!;
        expect(bounds.width).toBeGreaterThanOrEqual(44);
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
        await expect(control).toHaveCSS('touch-action', 'none');
        expect(await control.evaluate(button => {
          const { left, top, width, height } = button.getBoundingClientRect();
          return document.elementFromPoint(left + width / 2, top + height / 2) === button;
        })).toBe(true);
      }
      const initialMeasures = await Promise.all((await measures.all()).map(measure => measure.boundingBox()));
      await page.evaluate(() => window.dragStaffHarness.follow(0.27));
      await expect(measures.nth(0).locator('[data-sounding]')).toHaveCount(1);

      const note = band.getByRole('button', { name: 'Takt 1, Schlag 2, E4', exact: true });
      const bounds = (await note.boundingBox())!;
      const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      const session = await page.context().newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dy = 0) => session.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x: point.x, y: point.y + dy }],
      });
      const initialScroll = await page.evaluate(() => window.scrollY);
      try {
        await touch('touchStart');
        await touch('touchMove', -35);
        await expect(band.getByRole('status')).toHaveText('C5');
        await touch('touchMove', -20);
        await expect(band.getByRole('status')).toHaveText('H4');
        await expect(band.locator('.staff-band-drag-preview')).toBeVisible();
        const knot = band.locator('.loom-staff-knot:visible');
        const preview = band.locator('.staff-band-drag-preview ellipse');
        expect(await preview.evaluate(node => getComputedStyle(node).stroke))
          .not.toBe(await knot.evaluate(node => getComputedStyle(node).fill));
        await page.evaluate(() => window.dragStaffHarness.follow(1.15));
        await expect(measures.nth(1).locator('[data-sounding]')).toHaveCount(1);
        expect(await Promise.all((await measures.all()).map(measure => measure.boundingBox()))).toEqual(initialMeasures);
        expect(await page.evaluate(() => window.scrollY)).toBe(initialScroll);
        await touch('touchEnd');
      } finally {
        await session.detach();
      }

      await expect(page.locator('#source')).toHaveText(source.replace('c4 e4 g4', 'c4 b4 g4'));
      await expect(band.locator('.staff-band-drag-preview')).toHaveCount(0);
      await page.evaluate(() => window.dragStaffHarness.follow(2.26));
      const updated = band.getByRole('button', { name: 'Takt 1, Schlag 2, H4', exact: true });
      await expect(updated).toBeVisible();
      await expect(measures.nth(0).locator('[data-sounding]')).toHaveCount(1);
    });
  });
}

test('cancels a same-position drop or outside release and edits the focused note with arrow keys', async ({ page }) => {
  await openHarness(page, 'en-US');
  const band = page.getByRole('group', { name: 'Staff Band', exact: true });
  const note = band.getByRole('button', { name: 'Measure 2, beat 4, C4', exact: true });
  const bounds = (await note.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;

  await page.mouse.click(x, y);
  await expect(page.locator('#source')).toHaveText(source);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 10);
  await expect(band.getByRole('status')).toHaveText('E4');
  await page.mouse.move(0, y - 10);
  await page.mouse.up();
  await expect(page.locator('#source')).toHaveText(source);
  await expect(band.locator('.staff-band-drag-preview')).toHaveCount(0);

  await note.press('ArrowUp');
  await note.press('ArrowUp');
  await expect(page.locator('#source')).toHaveText(source.replace('g4 f4 d4 c4', 'g4 f4 d4 e4'));
  await page.evaluate(() => window.dragStaffHarness.follow(1.76));
  const updated = band.getByRole('button', { name: 'Measure 2, beat 4, E4', exact: true });
  await expect(updated).toBeFocused();
  await updated.press('ArrowDown');
  await expect(page.locator('#source')).toHaveText(source.replace('g4 f4 d4 c4', 'g4 f4 d4 d4'));
});

test('starts a second drag from the edited pitch before the next measure', async ({ page }) => {
  await openHarness(page, 'en-US');
  const band = page.getByRole('group', { name: 'Staff Band', exact: true });
  const note = band.getByRole('button', { name: 'Measure 1, beat 2, E4', exact: true });
  const bounds = (await note.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 5);
  await page.mouse.up();
  await expect(page.locator('#source')).toHaveText(source.replace('c4 e4', 'c4 f4'));

  await page.mouse.move(x, y);
  await page.mouse.down();
  await expect(band.getByRole('status')).toHaveText('F4');
  await page.mouse.move(x, y - 5);
  await expect(band.getByRole('status')).toHaveText('G4');
  await page.mouse.up();
  await expect(page.locator('#source')).toHaveText(source.replace('c4 e4', 'c4 g4'));
});

test('switches the sounding notation during a drag without interrupting the gesture', async ({ page }) => {
  await openHarness(page, 'en-US');
  const band = page.getByRole('group', { name: 'Staff Band', exact: true });
  await band.getByRole('button', { name: 'Measure 1, beat 2, E4', exact: true }).press('ArrowUp');
  const note = band.getByRole('button', { name: 'Measure 1, beat 1, C4', exact: true });
  const bounds = (await note.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 5);
  await expect(band.getByRole('status')).toHaveText('D4');
  await page.evaluate(() => window.dragStaffHarness.follow(2.26));
  const measure = band.getByRole('group', { name: /^Measure 1: C4 quarter note, F4/ });
  await expect(measure.locator('.staff-band-notehead').nth(1)).toHaveAttribute('data-sounding', '');
  await expect(band.getByRole('status')).toHaveText('D4');

  await page.mouse.move(x, y - 10);
  await expect(band.getByRole('status')).toHaveText('E4');
  await page.mouse.up();
  await expect(page.locator('#source')).toHaveText(source.replace('c4 e4', 'e4 f4'));
});

test('retains the focused note when playback stops with an edit pending', async ({ page }) => {
  await openHarness(page, 'en-US');
  const band = page.getByRole('group', { name: 'Staff Band', exact: true });
  await band.getByRole('button', { name: 'Measure 1, beat 2, E4', exact: true }).press('ArrowUp');
  await page.evaluate(() => window.dragStaffHarness.follow());
  await expect(band.getByRole('button', { name: 'Measure 1, beat 2, F4', exact: true })).toBeFocused();
});

test('opts a running Staff Band into pinned drag controls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHarness(page, 'en-US', true);
  const band = page.getByRole('group', { name: 'Staff Band', exact: true });
  await expect(band.getByRole('button')).toHaveCount(0);
  await page.evaluate(() => window.dragStaffHarness.follow(4.5));
  const playhead = band.locator('.staff-band-playhead');
  await expect(playhead).toBeVisible();
  await page.evaluate(() => window.dragStaffHarness.enable());
  await expect(band.getByRole('group', { name: /^Measure [12]:/ })).toHaveCount(2);
  await expect(band.getByRole('button')).toHaveCount(8);
  await expect(playhead).toBeHidden();
  await expect(band.locator('[data-sounding]')).toHaveCount(1);
});
