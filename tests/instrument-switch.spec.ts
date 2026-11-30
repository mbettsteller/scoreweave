import { expect, test } from '@playwright/test';
import { observeOutput } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

test('switches the sounding instrument at the next note without moving the accompaniment', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  const piano = demo.getByRole('radio', { name: 'Piano' });
  const marimba = demo.getByRole('radio', { name: 'Marimba' });
  const active = demo.locator('#demo-staff [data-active]');
  const pianoArt = demo.getByRole('img', { name: 'Piano' });
  const marimbaArt = demo.getByRole('img', { name: 'Marimba' });
  const heard = (frequency: number) => page.evaluate(target =>
    Math.abs((window.outputPitch?.() ?? 0) - target) < 8, frequency);

  await expect(piano).toBeChecked();
  await demo.getByRole('button', { name: 'Play' }).click();
  await expect(active).toHaveAttribute('data-note', '1');
  await marimba.press('Space');
  await expect(marimba).toBeChecked();
  await expect(pianoArt).toHaveAttribute('data-sounding', 'C4');
  await expect(active).toHaveAttribute('data-note', '2', { timeout: 1000 });
  await expect(marimbaArt).toHaveAttribute('data-sounding', 'E4', { timeout: 1000 });
  await expect.poll(() => heard(330), { intervals: [10, 16], timeout: 160 }).toBe(true);
  await expect(active).toHaveAttribute('data-note', '3');
  await expect(marimbaArt).toHaveAttribute('data-sounding', 'G4');
  await piano.press('Space');
  await expect(marimbaArt).toHaveAttribute('data-sounding', 'G4');
  // The G3 bass entrance at beat 1.5 is exposed after note 3 ends.
  await expect.poll(() => heard(196), { intervals: [10, 16], timeout: 620 }).toBe(true);
  await expect(active).toHaveAttribute('data-note', '4');
  await expect(pianoArt).toHaveAttribute('data-sounding', 'G4');
  await expect.poll(() => heard(784), { intervals: [10, 16], timeout: 240 }).toBe(true);
});

test('switches at the repeat and restarts from measure one with the selected instrument', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  const play = demo.getByRole('button', { name: 'Play' });
  const stop = demo.getByRole('button', { name: 'Stop' });
  const marimba = demo.getByRole('radio', { name: 'Marimba' });
  const active = demo.locator('#demo-staff [data-active]');
  const marimbaArt = demo.getByRole('img', { name: 'Marimba' });

  const repeat = page.evaluate(() => new Promise<number>(resolve => {
    let first = 0;
    const staff = document.querySelector('#demo-staff')!;
    const observer = new MutationObserver(() => {
      if (!staff.querySelector('[data-note="1"][data-active]')) return;
      if (!first) {
        first = performance.now();
      } else {
        observer.disconnect();
        resolve(performance.now() - first);
      }
    });
    observer.observe(staff, { subtree: true, attributes: true, attributeFilter: ['data-active'] });
  }));

  await play.click();
  await expect(active).toHaveAttribute('data-note', '19', { timeout: 9500 });
  // Switch during the final note and check that it keeps its instrument.
  await page.waitForTimeout(300);
  await marimba.press('Space');
  await expect(demo.getByRole('img', { name: 'Piano' })).toHaveAttribute('data-sounding', 'C4');
  expect(await repeat).toBeCloseTo(8570, -2);
  await expect(active).toHaveAttribute('data-note', '1', { timeout: 220 });
  await expect(marimbaArt).toHaveAttribute('data-sounding', 'C4', { timeout: 220 });
  await expect.poll(() => marimbaArt.evaluate(art =>
    art.getAnimations({ subtree: true }).some(animation => animation.playState === 'running'),
  ), { intervals: [10, 16], timeout: 140 }).toBe(true);
  const heardMarimba = () => page.evaluate(() => Math.abs((window.outputPitch?.(-36) ?? 0) - 262) < 8);
  await expect.poll(heardMarimba, { intervals: [10, 16], timeout: 215 }).toBe(true);

  await stop.press('Space');
  await expect(active).toHaveCount(0);
  await expect(marimbaArt).not.toHaveAttribute('data-sounding');
  expect(await marimbaArt.evaluate(art => art.getAnimations({ subtree: true }).length)).toBe(0);
  await expect(marimba).toBeChecked();
  await play.press('Space');
  await expect(active).toHaveAttribute('data-note', '1');
  await expect(marimbaArt).toHaveAttribute('data-sounding', 'C4');
  await expect.poll(heardMarimba, { intervals: [10, 16], timeout: 215 }).toBe(true);
});
