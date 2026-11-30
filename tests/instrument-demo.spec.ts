import { expect, test } from '@playwright/test';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

test('opens the instrument demo without playing sound', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  await expect(demo.getByRole('button', { name: 'Play' })).toBeVisible();
  const staff = demo.getByRole('img', { name: 'Four-measure melody in 4/4' });
  await expect(staff).toBeVisible();
  await expect(staff.locator('.vf-stave')).toHaveCount(4);
  await expect(staff.locator('.vf-stavenote')).toHaveCount(20);
  await expect(demo.locator('[data-active]')).toHaveCount(0);
  await expectSilentOutput(page);
});

test('follows the sounding melody through all four measures and the repeat', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });

  await page.evaluate(() => {
    window.demoNotes = [];
    const staff = document.querySelector('#demo-staff')!;
    new MutationObserver(() => {
      const current = staff.querySelector<HTMLElement>('[data-active]')?.dataset.note;
      if (current) window.demoNotes.push({ note: Number(current), time: performance.now() });
    }).observe(staff, { subtree: true, attributes: true, attributeFilter: ['data-active'] });
  });

  await demo.getByRole('button', { name: 'Play' }).press('Space');
  await expect(demo.locator('[data-active]')).toBeVisible();
  const heardPitches = await page.evaluate(async () => {
    const heard = { bass: false, piano: false, snare: false };
    while (window.demoNotes.length < 20) {
      const timestamp = window.demoNotes[0]?.time;
      const time = timestamp === undefined ? -1 : (performance.now() - timestamp) / 1000;
      const pitch = window.outputPitch?.() ?? 0;
      // The sketch exposes the bass after the third Melody note and an E4
      // piano harmonic near the end of measure one.
      if (time >= 0.90 && time <= 1.13 && Math.abs(pitch - 196) < 7) heard.bass = true;
      if (time >= 1.74 && time <= 2.01 && Math.abs(pitch - 659) < 7) heard.piano = true;
      // During the fourth beat of measure two the snare sounds alone.
      // The analyser can see it before the output-clock position catches up.
      if (time >= 3.70 && time <= 4.12 && (window.outputPitch?.(-88) ?? 0) > 2_000) {
        heard.snare = true;
      }
      await new Promise(resolve => setTimeout(resolve, 16));
    }
    return heard;
  });
  expect(heardPitches).toEqual({ bass: true, piano: true, snare: true });

  const phrase = await page.evaluate(() => window.demoNotes.slice(0, 20));
  expect(phrase.map(({ note }) => note)).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 1,
  ]);
  for (const [index, beat] of [0, 0.75, 1, 2, 2.5, 3, 4, 5, 5.5, 6, 8, 8.75, 9, 10, 10.5, 11, 12, 13, 14, 16].entries()) {
    expect(Math.abs((phrase[index].time - phrase[0].time) / 1000 - beat * 60 / 112)).toBeLessThan(0.09);
  }
});

declare global {
  interface Window {
    demoNotes: { note: number; time: number }[];
    melodyPitchAfterStall?: number;
  }
}

test('stops queued sound and restarts from the first melody note', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  const play = demo.getByRole('button', { name: 'Play' });
  const stop = demo.getByRole('button', { name: 'Stop' });
  const active = demo.locator('[data-active]');
  const pitch = () => outputPitch(page);

  await play.press('Space');
  await expect(active).toHaveAttribute('data-note', '1');
  await expect.poll(pitch, { intervals: [16, 32] }).toBeGreaterThan(0);
  await stop.press('Space');
  await expect(active).toHaveCount(0);

  await expectSilentOutput(page);

  await play.press('Space');
  await expect(active).toHaveAttribute('data-note', '1');
  await expect.poll(pitch, { intervals: [16, 32] }).toBeGreaterThan(0);
  await expect(active).toHaveAttribute('data-note', '3');
});

test('keeps playing the melody when the main thread stalls', async ({ browserName, page }) => {
  test.skip(browserName !== 'chromium', 'Requires fresh analyser data inside the blocked main-thread turn.');
  await observeOutput(page);
  await gotoInstrumentDemo(page);

  await page.evaluate(() => {
    const staff = document.querySelector('#demo-staff')!;
    const observer = new MutationObserver(() => {
      if (!staff.querySelector('[data-note="1"][data-active]')) return;
      observer.disconnect();
      // Observe the E4 piano harmonic in measure one before any queued
      // JavaScript timer gets a chance to run again.
      const until = performance.now() + 1760;
      while (performance.now() < until) { /* Simulate a long task. */ }
      window.melodyPitchAfterStall = window.outputPitch?.() ?? 0;
    });
    observer.observe(staff, { subtree: true, attributes: true, attributeFilter: ['data-active'] });
  });

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.melodyPitchAfterStall)).toBeCloseTo(659, -1);
});
