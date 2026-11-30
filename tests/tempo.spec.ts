import { expect, test, type Page } from '@playwright/test';
import * as music from '../src/phrase';
import { gotoPitchLesson } from './navigation';

declare global {
  interface Window {
    tempoAttacks: number[];
    tempoRenderJumpMs: number;
    tempoGainDelayMs: number;
  }
}

async function startTimedPhrase(page: Page) {
  const epoch = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: epoch });
  await page.addInitScript(() => {
    const outputLag = 0.2;
    window.tempoRenderJumpMs = 0;
    window.tempoGainDelayMs = 0;
    Object.defineProperty(AudioContext.prototype, 'currentTime', {
      get: () => (performance.now() + window.tempoRenderJumpMs) / 1000,
    });
    AudioContext.prototype.getOutputTimestamp = function () {
      return { contextTime: Math.max(0, this.currentTime - outputLag), performanceTime: performance.now() };
    };
    window.GainNode = class extends GainNode {
      constructor(context: BaseAudioContext, options?: GainOptions) {
        super(context, options);
        window.tempoRenderJumpMs += window.tempoGainDelayMs;
        window.tempoGainDelayMs = 0;
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    window.tempoAttacks = [];
    AudioBufferSourceNode.prototype.start = function (when = 0, offset?: number, duration?: number) {
      window.tempoAttacks.push(when);
      return start.call(this, when, offset, duration);
    };
  });
  await gotoPitchLesson(page);
  await page.clock.pauseAt(new Date(epoch.getTime() + 10_000));
  await page.getByRole('button', { name: 'Play phrase' }).press('Space');
  await expect.poll(() => page.evaluate(() => window.tempoAttacks.length)).toBe(1);
}

function timedAttacks(page: Page) {
  return page.evaluate(() => {
    const [first] = window.tempoAttacks;
    return window.tempoAttacks.map(time => Math.round((time - first) * 1000));
  });
}

test('tempo applies to the next audible beat after that beat has begun rendering', async ({ page }) => {
  await startTimedPhrase(page);
  // Render time is 40 ms into F4. Estimated output is still on E4.
  await page.clock.runFor(3_100);
  await expect(page.locator('mark')).toHaveText('e4');
  await page.getByRole('combobox', { name: 'Tempo' }).press('End');
  await page.clock.runFor(2_600);
  expect(await timedAttacks(page)).toEqual([0, 1000, 2000, 3000, 3500, 4000, 4500, 5000]);
});

test('after a missed render deadline the remaining quarter notes retain their spacing', async ({ page }) => {
  await startTimedPhrase(page);
  await page.clock.runFor(1_980);
  expect(await timedAttacks(page)).toEqual([0, 1000, 2000]);
  await page.clock.fastForward(1_400);
  await expect(page.locator('mark')).toHaveCount(0);
  await page.clock.runFor(5_450);

  const attacks = await timedAttacks(page);
  const resumed = attacks[3];
  expect(resumed).toBeGreaterThan(3_320);
  expect(attacks).toEqual([0, 1000, 2000, resumed, resumed + 1000, resumed + 2000,
    resumed + 3000, resumed + 4000]);
  await expect(page.locator('mark')).toHaveCount(0);
});

for (const [gap, missedMs] of [['past F4', 1_400], ['past the original phrase end', 6_700]] as const) {
  test(`a tempo request before the scheduler wakes applies to recovered F4 ${gap}`, async ({ page }) => {
    await startTimedPhrase(page);
    await page.clock.runFor(1_980);
    expect(await timedAttacks(page)).toEqual([0, 1000, 2000]);

    // Rendering advances during an interruption, before the overdue timer can run.
    await page.evaluate(ms => { window.tempoRenderJumpMs = ms; }, missedMs);
    await page.getByRole('combobox', { name: 'Tempo' }).press('End');
    await page.clock.runFor(6_350);

    const attacks = await timedAttacks(page);
    const resumed = attacks[3];
    expect(resumed).toBeGreaterThan(1920 + missedMs);
    expect(attacks).toEqual([0, 1000, 2000, resumed, resumed + 500, resumed + 1000,
      resumed + 1500, resumed + 2000]);
    await expect(page.locator('mark')).toHaveCount(0);
  });
}

test('a note missed during audio graph setup recovers with the rest of the phrase', async ({ page }) => {
  await startTimedPhrase(page);
  await page.clock.runFor(900);
  expect(await timedAttacks(page)).toEqual([0]);
  await page.evaluate(() => { window.tempoGainDelayMs = 140; });
  await page.clock.runFor(7_500);

  const attacks = await timedAttacks(page);
  expect(attacks).toHaveLength(8);
  const d4 = attacks[1];
  expect(d4).toBeGreaterThan(1_040);
  expect(attacks).toEqual([0, ...Array.from({ length: 7 }, (_, index) => d4 + index * 1_000)]);
  await expect(page.locator('mark')).toHaveCount(0);
});

test('a tempo request during E4 changes the duration from F4 onward', () => {
  const timeline = music.changeTempo(music.phrase, 2.5, 120);
  expect(timeline.map(note => [note.name, note.start, note.end])).toEqual([
    ['C4', 0, 1], ['D4', 1, 2], ['E4', 2, 3], ['F4', 3, 3.5],
    ['G4', 3.5, 4], ['A4', 4, 4.5], ['B4', 4.5, 5], ['C5', 5, 5.5],
  ]);
});

test('keyboard tempo change preserves the sounding event across the barline', async ({ page }) => {
  await gotoPitchLesson(page);
  const tempo = page.getByRole('combobox', { name: 'Tempo' });
  const keys = page.locator('.piano-key[aria-pressed=true]');
  const staff = page.locator('.staff-note[aria-pressed=true]');
  const token = page.locator('mark');
  await page.getByRole('button', { name: 'Play phrase' }).press('Enter');
  await expect(token).toHaveText('e4');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(tempo).toBeFocused();
  await expect(tempo).toHaveCSS('outline-style', 'solid');
  await tempo.press('End');
  await expect(tempo).toHaveValue('120');
  const start = Date.now();
  for (const name of ['F4', 'G4', 'A4', 'B4', 'C5']) {
    await expect(token).toHaveText(name.toLowerCase(), { timeout: 1500 });
    await expect(keys).toHaveAccessibleName(name + ' on the piano');
    await expect(staff).toHaveAccessibleName(name + ' on the staff');
  }
  await expect(page.locator('mark, button[aria-pressed=true]')).toHaveCount(0);
  expect(Date.now() - start).toBeLessThan(4000);
});

test('stop cancels a pending tempo change and replay starts at the selected tempo', async ({ page }) => {
  await gotoPitchLesson(page);
  const play = page.getByRole('button', { name: 'Play phrase' });
  const stop = page.getByRole('button', { name: 'Stop' });
  const token = page.locator('mark');
  await play.press('Space');
  await expect(token).toHaveText('d4');
  await page.getByRole('combobox', { name: 'Tempo' }).press('End');
  await stop.press('Space');
  await expect(page.locator('mark, button[aria-pressed=true]')).toHaveCount(0);
  await page.waitForTimeout(1100); // Cross the cancelled E4 onset.
  await expect(page.locator('mark, button[aria-pressed=true]')).toHaveCount(0);
  await play.press('Enter');
  for (const name of ['c4', 'd4', 'e4', 'f4', 'g4', 'a4', 'b4', 'c5']) {
    await expect(token).toHaveText(name, { timeout: 950 });
  }
  await expect(token).toHaveCount(0, { timeout: 950 });
  await expect(page.getByRole('status')).toBeEmpty();
});
