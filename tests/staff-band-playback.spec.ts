import { expect, test, type Page } from '@playwright/test';
import { gotoInstrumentDemo } from './navigation';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';

const beatSeconds = 60 / 112;
const outputLag = 0.3;

declare global {
  interface Window {
    staffBandOutputBeat: number;
    staffBandRenderBeat: number;
  }
}

async function controlOutputClock(page: Page) {
  await page.addInitScript(({ beatSeconds, outputLag }) => {
    window.staffBandOutputBeat = 0;
    let playbackStart: number | undefined;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration?: number) {
      if (this.loop) playbackStart ??= when;
      if (duration === undefined) start.call(this, when, offset);
      else start.call(this, when, offset, duration);
    };
    AudioContext.prototype.getOutputTimestamp = function () {
      window.staffBandRenderBeat = playbackStart === undefined ? 0 : (this.currentTime - playbackStart) / beatSeconds;
      const limit = playbackStart === undefined ? 0 : playbackStart + window.staffBandOutputBeat * beatSeconds;
      return { contextTime: Math.max(0, Math.min(this.currentTime - outputLag, limit)), performanceTime: performance.now() };
    };
  }, { beatSeconds, outputLag });
}

async function openTune(page: Page) {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  return page.getByRole('region', { name: 'Write a tune' });
}

test('scrolls the engraved notes past a fixed playhead on the audible clock', async ({ page }) => {
  await controlOutputClock(page);
  const tune = await openTune(page);
  const band = tune.getByRole('group', { name: 'Staff Band', exact: true });
  const firstMeasure = band.getByRole('group', { name: /^Measure 1:/ });
  const notes = firstMeasure.locator('.staff-band-notehead');
  const playhead = band.locator('.staff-band-playhead');

  await expect(notes.nth(0)).toHaveAttribute('data-sounding', '');
  await expect(firstMeasure.locator('.loom-staff-knot:visible')).toHaveCSS('fill', 'rgb(244, 196, 48)');
  await expect(playhead).toHaveCSS('background-color', 'rgb(244, 196, 48)');
  const first = await playhead.boundingBox();
  expect(first).not.toBeNull();
  const viewport = (await band.locator('.staff-band-viewport').boundingBox())!;
  expect((first!.x + first!.width / 2 - viewport.x) / viewport.width).toBeCloseTo(0.25, 2);
  const start = (await firstMeasure.boundingBox())!.x;
  await expect(band.getByRole('group', { name: /^Measure 5:/ })).toHaveCount(0);
  const firstNote = (await notes.nth(0).boundingBox())!;
  expect(Math.abs(firstNote.x + firstNote.width / 2 - (first!.x + first!.width / 2))).toBeLessThan(2);

  await page.evaluate(() => { window.staffBandOutputBeat = 0.5; });
  await expect.poll(async () => (await firstMeasure.boundingBox())!.x).toBeLessThan(start - 3);
  await expect.poll(() => page.evaluate(() => window.staffBandRenderBeat)).toBeGreaterThan(1.1);
  await expect(notes.nth(0)).toHaveAttribute('data-sounding', '');

  await page.evaluate(() => { window.staffBandOutputBeat = 1.01; });
  await expect(notes.nth(1)).toHaveAttribute('data-sounding', '');
  const secondNote = (await notes.nth(1).boundingBox())!;
  const fixed = (await playhead.boundingBox())!;
  expect(Math.abs(secondNote.x + secondNote.width / 2 - (fixed.x + fixed.width / 2))).toBeLessThan(2);
  expect(fixed.x).toBe(first!.x);
});

test('shows an edit in the coming measure and switches the sounding notation at the audible boundary', async ({ page }) => {
  await controlOutputClock(page);
  const tune = await openTune(page);
  const band = tune.getByRole('group', { name: 'Staff Band', exact: true });
  const first = band.getByRole('group', { name: /^Measure 1:/ });
  const second = band.getByRole('group', { name: /^Measure 2:/ });
  await expect(first.locator('[data-sounding]')).toHaveCount(1);
  const openingX = (await first.boundingBox())!.x;

  const current = tune.getByRole('button', { name: 'Measure 1, beat 1, C4' });
  await current.press('Space');
  await current.press('ArrowUp');
  const upcoming = tune.getByRole('button', { name: 'Measure 2, beat 1, C4' });
  await upcoming.press('Space');
  await upcoming.press('ArrowUp');
  await tune.getByRole('switch', { name: 'Measure 2, beat 2, C4' }).press('Space');

  await expect(tune.locator('code')).toContainText('<[d4 c4 c4 c4] [d4 ~ c4 c4]>');
  await expect(first).toHaveAccessibleName(/^Measure 1: C4 quarter note/);
  await expect(first.locator('.staff-band-notehead').first()).toHaveAttribute('data-sounding', '');
  await expect(second).toHaveAccessibleName(/^Measure 2: D4 quarter note/);
  await expect(second.locator('[data-sounding]')).toHaveCount(0);

  const openingMeasure = await first.elementHandle();
  await tune.getByRole('radio', { name: 'Marimba' }).check();
  await expect(tune.locator('code')).toContainText('.s("marimba")._staff()');
  await expect.poll(() => openingMeasure!.evaluate(measure => measure.isConnected)).toBe(false);
  await expect(first).toHaveAccessibleName(/^Measure 1: C4 quarter note/);
  await expect(first.locator('.staff-band-notehead').first()).toHaveAttribute('data-sounding', '');
  await expect(second).toHaveAccessibleName(/^Measure 2: D4 quarter note/);

  await page.evaluate(() => { window.staffBandOutputBeat = 4.01; });
  await expect(second.locator('.staff-band-notehead').first()).toHaveAttribute('data-sounding', '');
  await expect(first.locator('[data-sounding]')).toHaveCount(0);
  const secondOnsetX = (await second.boundingBox())!.x;

  await page.evaluate(() => { window.staffBandOutputBeat = 5.1; });
  await expect(band.locator('[data-sounding]')).toHaveCount(0);
  await expect.poll(async () => (await second.boundingBox())!.x).toBeLessThan(secondOnsetX - 3);

  await tune.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
  await expect(first).toHaveAccessibleName(/^Measure 1: D4 quarter note/);
  await expect(band.locator('[data-sounding]')).toHaveCount(0);
  await expect.poll(async () => Math.abs((await first.boundingBox())!.x - openingX)).toBeLessThan(0.5);
});

test.describe('German Tune audition on a phone', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 }, colorScheme: 'dark' });

  test('auditions a named note by touch and keyboard with the chosen instrument', async ({ page }) => {
    await observeOutput(page);
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Schreibe eine Melodie' }).tap();
    const tune = page.getByRole('region', { name: 'Schreibe eine Melodie' });
    await tune.getByRole('button', { name: 'Stopp', exact: true }).tap();
    await tune.getByRole('button', { name: 'Takt 1, Schlag 1, C4' }).tap();
    const up = tune.getByRole('button', { name: 'Note nach oben bewegen' });
    for (let step = 0; step < 6; step++) await up.tap();
    await tune.getByRole('radio', { name: 'Marimba' }).check();

    const band = tune.getByRole('group', { name: 'Notenband', exact: true });
    const note = band.getByRole('button', { name: 'H4 anhören' });
    const expectH4 = () => expect.poll(async () => Math.abs(await outputPitch(page, -38) - 493.88), {
      intervals: [16, 32], timeout: 500,
    }).toBeLessThan(8);
    await expect(note).toBeVisible();
    await note.tap();
    await expectH4();
    await expect(band.getByRole('status')).toHaveText('H4');
    await expectSilentOutput(page, 120);

    await note.press('Enter');
    await expectH4();
    await tune.getByRole('button', { name: 'Stopp', exact: true }).tap();
    await expectSilentOutput(page, 120);
    await expect(band.getByRole('status')).toBeEmpty();
  });
});
