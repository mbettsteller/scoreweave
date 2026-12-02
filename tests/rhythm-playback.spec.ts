import { expect, test } from '@playwright/test';
import { expectPianoPitch, observeOutput } from './web-audio';
import { gotoPitchLesson } from './navigation';

declare global {
  interface Window {
    rhythmAttacks: number[];
    rhythmBeats: { beat: string | undefined; time: number }[];
  }
}

test('counts all four beats on time despite a delayed scheduler wake', async ({ page }) => {
  await observeOutput(page);
  await page.addInitScript(() => {
    window.rhythmAttacks = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset?: number, duration?: number) {
      window.rhythmAttacks.push(when);
      return start.call(this, when, offset, duration);
    };
    const setTimeout = window.setTimeout;
    Object.defineProperty(window, 'setTimeout', {
      value: (handler: TimerHandler, delay = 0, ...args: unknown[]) => {
        // Simulate a late wake before beat 3 while the audio clock and paint stay live.
        const extra = window.rhythmAttacks.length === 1 && delay > 1600 && delay < 2200 ? 650 : 0;
        return setTimeout(handler, delay + extra, ...args);
      },
    });
  });
  await gotoPitchLesson(page);
  await page.getByRole('button', { name: 'Open rhythm lesson' }).click();
  await expect(page.locator('#rhythm-pattern')).toHaveText('note("c4 ~ c4 ~").s("piano").gain(1)');
  await page.evaluate(() => {
    window.rhythmBeats = [];
    const score = document.querySelector('#rhythm-staff')!;
    const observer = new MutationObserver(() => {
      const current = score.querySelector<HTMLElement>('[data-active]')?.dataset.beat;
      if (window.rhythmBeats.at(-1)?.beat !== current) {
        window.rhythmBeats.push({ beat: current, time: performance.now() });
      }
    });
    observer.observe(score, { attributes: true, subtree: true, attributeFilter: ['data-active'] });
  });

  const play = page.getByRole('button', { name: 'Play measure' });
  const stop = page.getByRole('region', { name: 'Quarter notes and quarter rests' })
    .getByRole('button', { name: 'Stop' });
  const active = page.locator('#rhythm-staff [data-active]');
  const pitch = () => page.evaluate(() => window.outputPitch?.() ?? 0);
  const attacks = () => page.evaluate(() => window.rhythmAttacks);

  await play.press('Space');
  for (const [i, expectedPitch] of [261.63, 0, 261.63, 0].entries()) {
    await expect(active).toHaveAttribute('data-beat', String(i + 1));
    const highlight = await active.evaluate(element => {
      const style = getComputedStyle(element, '::after');
      return { fill: style.backgroundColor, edge: style.borderTopStyle, height: style.height };
    });
    expect(highlight).toEqual({
      fill: 'rgb(244, 196, 48)',
      edge: expectedPitch ? 'solid' : 'none',
      height: expectedPitch ? '16px' : '3px',
    });
    if (expectedPitch) {
      expect(await active.evaluate(element => getComputedStyle(element, '::after').borderTopColor))
        .toBe('rgb(200, 35, 110)');
    }
    if (expectedPitch) await expectPianoPitch(page, expectedPitch);
    else await expect.poll(pitch, { intervals: [16, 32], timeout: 750 }).toBe(0);
    await expect(active).toHaveAttribute('data-beat', String(i + 1));
  }
  await expect(active).toHaveCount(0);
  const measure = await page.evaluate(() => window.rhythmBeats);
  expect(measure.map(({ beat }) => beat)).toEqual(['1', '2', '3', '4', undefined]);
  for (let i = 1; i < measure.length; i++) {
    expect(Math.abs(measure[i].time - measure[i - 1].time - 1000)).toBeLessThan(200);
  }
  const firstPlay = await attacks();
  expect(firstPlay).toHaveLength(2);
  expect(firstPlay[1] - firstPlay[0]).toBeCloseTo(2, 2);

  await play.press('Space');
  await expect(active).toHaveAttribute('data-beat', '2');
  await expect.poll(attacks).toHaveLength(4);
  await stop.press('Space');
  await expect(active).toHaveCount(0);
  await expect.poll(pitch).toBe(0);
  const cancelledPitch = await page.evaluate(async () => {
    let peak = 0;
    const end = performance.now() + 1600;
    while (performance.now() < end) {
      peak = Math.max(peak, window.outputPitch?.() ?? 0);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    return peak;
  });
  expect(cancelledPitch).toBe(0);
  await play.press('Space');
  await expect(active).toHaveAttribute('data-beat', '1');
  await expectPianoPitch(page, 261.63);
  await expect(active).toHaveAttribute('data-beat', '2');
  await stop.press('Space');
  await expect(active).toHaveCount(0);
});

for (const [locale, entry, title, instruction] of [
  ['fr-FR', 'Open rhythm lesson', 'Quarter notes and quarter rests', 'Count four beats.'],
  ['de-AT', 'Rhythmuslektion öffnen', 'Viertelnoten und Viertelpausen', 'Zähle vier Schläge.'],
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test('uses the supported rhythm lesson language', async ({ page }) => {
      await gotoPitchLesson(page);
      await page.getByRole('button', { name: entry }).click();
      const lesson = page.getByRole('region', { name: title });
      await expect(lesson).toHaveAttribute('lang', locale === 'de-AT' ? 'de' : 'en');
      await expect(lesson.getByText(instruction, { exact: false })).toBeVisible();
    });
  });
}

test('plays the measure on retry after a cold piano sample request fails', async ({ page }) => {
  await observeOutput(page);
  let failFirstRequest = true;
  await page.route(/\/assets\/piano-c4[^/]*\.wav(?:\?|$)/, route => {
    if (!failFirstRequest) return route.continue();
    failFirstRequest = false;
    return route.abort();
  });
  await gotoPitchLesson(page);
  await page.getByRole('button', { name: 'Open rhythm lesson' }).click();
  const lesson = page.getByRole('region', { name: 'Quarter notes and quarter rests' });
  const play = lesson.getByRole('button', { name: 'Play measure' });
  const error = lesson.getByRole('status').filter({ hasText: 'Audio playback failed. Try again.' });
  const active = lesson.locator('#rhythm-staff [data-active]');

  await play.click();
  await expect(error).toBeVisible();
  await expect(active).toHaveCount(0);

  await play.click();
  await expect(active).toHaveAttribute('data-beat', '1');
  await expect(error).toHaveCount(0);
  await expectPianoPitch(page, 261.63);
});
