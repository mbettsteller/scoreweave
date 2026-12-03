import { expect, test, type Page } from '@playwright/test';
import { handOverToBackstage } from '../src/intro/hand-over';
import { firstVisitKey } from './first-visit';
import { installVoiceMicrophone } from './voice-microphone';
import { expectSilentOutput, observeOutput } from './web-audio';

const measureDuration = 4 * 60 / 112;
const stopName = { name: 'Stop', exact: true } as const;

test('hands Backstage the running playback and its audible clock after closing the Intro view', () => {
  const calls: string[] = [];
  const cutoffs: number[] = [];
  const playback = {
    startTime: 11,
    endTime: 28,
    outputTime: () => 11.9,
    stopAt: (time: number) => cutoffs.push(time),
    stop: () => calls.push('stop playback'),
  };
  handOverToBackstage(playback, () => calls.push('close Intro view'), {
    open(focus, beat) {
      expect(focus).toBe(false);
      expect(beat).toBe(playback);
      beat?.stopAt(27);
      calls.push('open Backstage');
      beat?.stop();
    },
    focusFirstControl: () => calls.push('focus Backstage'),
  });
  expect(calls).toEqual(['close Intro view', 'open Backstage', 'stop playback', 'focus Backstage']);
  expect(cutoffs).toEqual([27]);
});

type AudioStart = { time: number; loop: boolean };

declare global {
  interface Window {
    readHandoverAudio: () => { time?: number; starts: AudioStart[] };
    readIntroIntervals: () => number[];
    resumeHandoverClock: () => void;
    handoverGainTimes: { fades: number[]; cutoffs: number[] };
  }
}

type FadeOptions = { replay?: boolean; offline?: boolean };

async function playFromFade(page: Page, { replay = false, offline = false }: FadeOptions = {}) {
  await page.addInitScript(() => {
    window.__introStart = 'fade';
    let context: BaseAudioContext | undefined;
    const starts: AudioStart[] = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration?: number) {
      if (this.buffer && when > 0) {
        context = this.context;
        starts.push({ time: when, loop: this.loop });
      }
      Reflect.apply(start, this, duration === undefined ? [when, offset] : [when, offset, duration]);
    };
    window.readHandoverAudio = () => ({ time: context?.currentTime, starts });
  });
  await observeOutput(page);
  await page.goto('/');
  const start = page.getByRole('button', { name: replay ? 'Intro again' : 'Go', exact: true });
  if (offline) {
    await expect(start).toBeEnabled();
    await page.context().setOffline(true);
  }
  await start.click();
}

async function startFromFade(page: Page, options?: FadeOptions) {
  await playFromFade(page, options);
  await expect(page.getByRole('heading', { name: 'Give the beat a voice.' })).toBeVisible();
  await expect(page.locator('#intro')).toBeHidden();
  await expect(page.getByRole('button', stopName)).toBeVisible();
}

function expectAudibleOutput(page: Page) {
  return expect.poll(() => page.evaluate(() => window.outputLevel!())).toBeGreaterThan(0.015);
}

async function holdIntroOutputClock(page: Page) {
  await page.addInitScript(() => {
    const active = new Map<number, number>();
    const set = window.setInterval;
    const clear = window.clearInterval;
    Object.assign(window, {
      setInterval(handler: TimerHandler, delay = 0, ...args: unknown[]) {
        const id: number = Reflect.apply(set, window, [handler, delay, ...args]);
        active.set(id, delay);
        return id;
      },
      clearInterval(id?: number) {
        if (id !== undefined) active.delete(id);
        clear.call(window, id);
      },
    });
    window.readIntroIntervals = () => [...active.values()];

    const readTimestamp = AudioContext.prototype.getOutputTimestamp;
    let held = true;
    AudioContext.prototype.getOutputTimestamp = function () {
      return held
        ? { contextTime: 0, performanceTime: performance.now() }
        : readTimestamp?.call(this) ?? {};
    };
    window.resumeHandoverClock = () => { held = false; };
  });
}

test.describe('Intro continues into Backstage', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the Intro drums keep sounding as Backstage opens after the fade', async ({ page }) => {
    await startFromFade(page);
    await expect(page.getByRole('button', { name: 'Record my voice' })).toBeFocused();
    await expectAudibleOutput(page);

    const starts = await page.evaluate(() => window.readHandoverAudio().starts);
    expect(starts.some(source => !source.loop)).toBe(true);
    expect(starts.some(source => source.loop)).toBe(false);
  });

  test('Record silences the beat during capture and then plays the Voice Sound with drums', async ({ page }) => {
    await installVoiceMicrophone(page);
    await startFromFade(page);
    await expectAudibleOutput(page);

    await page.getByRole('button', { name: 'Record my voice' }).click();
    await expect(page.getByRole('status')).toHaveText('Recording… 2');
    await expectSilentOutput(page, 600);
    await expect(page.getByRole('heading', { name: 'Your voice on the beat' })).toBeVisible();
    await expectAudibleOutput(page);
    await expect(page.locator('#backstage-score [data-active][data-note]')).toBeVisible();
  });

  test('Marimba starts both Backstage sources on the next measure of the Intro beat offline', async ({ page }) => {
    await startFromFade(page, { offline: true });
    const before = await page.evaluate(() => window.readHandoverAudio());
    const firstIntroSound = before.starts.find(source => !source.loop);
    expect(firstIntroSound).toBeDefined();
    expect(before.time).toBeDefined();

    await page.getByRole('button', { name: 'Play with marimba' }).click();
    await expect.poll(() => page.evaluate(() =>
      window.readHandoverAudio().starts.filter(source => source.loop).length,
    )).toBe(2);

    const starts = await page.evaluate(() => window.readHandoverAudio().starts.filter(source => source.loop));
    expect(starts[0].time).toBe(starts[1].time);
    expect(starts[0].time).toBeGreaterThan(before.time!);
    expect(starts[0].time - before.time!).toBeLessThan(measureDuration + 0.3);
    const measure = (starts[0].time - firstIntroSound!.time) / measureDuration;
    expect(measure).toBeCloseTo(Math.round(measure), 2);

    await expect(page.locator('#backstage-score [data-active][data-note]')).toBeVisible();
    await expectAudibleOutput(page);
  });

  test('Stop silences the beat and leaves the opening controls available', async ({ page }) => {
    await startFromFade(page);
    await expectAudibleOutput(page);

    await page.getByRole('button', stopName).click();
    await expect(page.getByRole('button', stopName)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Record my voice' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play with marimba' })).toBeVisible();
    await expectSilentOutput(page, 600);
  });

  test('Intro again hands over audible drums that Stop can silence', async ({ page }) => {
    await page.addInitScript(key => localStorage.setItem(key, '1'), firstVisitKey);
    await startFromFade(page, { replay: true });
    await expectAudibleOutput(page);
    await expect(page.getByRole('button', { name: 'Record my voice' })).toBeFocused();

    await page.getByRole('button', stopName).click();
    await expect(page.getByRole('button', stopName)).toBeHidden();
    await expectSilentOutput(page, 600);
    expect(await page.evaluate(key => localStorage.getItem(key), firstVisitKey)).toBe('1');
  });

  test('the beat stops after eight measures when Backstage is left idle', async ({ page }) => {
    test.setTimeout(40_000);
    await page.addInitScript(() => {
      const cutoffs: number[] = [];
      const fades: number[] = [];
      window.handoverGainTimes = { fades, cutoffs };
      const setValueAtTime = AudioParam.prototype.setValueAtTime;
      AudioParam.prototype.setValueAtTime = function (value, time) {
        if (value === 0 && time > 0) cutoffs.push(time);
        return setValueAtTime.call(this, value, time);
      };
      const linearRamp = AudioParam.prototype.linearRampToValueAtTime;
      AudioParam.prototype.linearRampToValueAtTime = function (value, time) {
        if (value === 0 && time > 0) fades.push(time);
        return linearRamp.call(this, value, time);
      };
    });
    await startFromFade(page);
    const { fades: [fadeEnd], cutoffs } = await page.evaluate(() => window.handoverGainTimes);
    expect(fadeEnd).toBeDefined();
    const expectedEnd = fadeEnd + 8 * measureDuration;
    expect(cutoffs.some(time => Math.abs(time - expectedEnd) < 0.01)).toBe(true);
    await expectAudibleOutput(page);

    await expect(page.getByRole('button', stopName)).toBeHidden({ timeout: 20_000 });
    await expectSilentOutput(page, 600);
  });

  test('opening a Backstage activity silences the beat inherited from a replay', async ({ page }) => {
    await page.addInitScript(key => localStorage.setItem(key, '1'), firstVisitKey);
    await startFromFade(page, { replay: true });
    await expectAudibleOutput(page);

    await page.getByRole('button', { name: 'Code', exact: true }).click();
    await expect(page.locator('#learning-editor')).toBeVisible();
    await expect(page.locator('#backstage')).toBeHidden();
    await expectSilentOutput(page, 600);
  });

  test('drums expire even when the Intro output clock cannot advance to handover', async ({ page }) => {
    test.setTimeout(40_000);
    await holdIntroOutputClock(page);
    await playFromFade(page);
    await expectAudibleOutput(page);
    expect(await page.evaluate(() => window.readIntroIntervals())).toContain(40);
    const opening = await page.evaluate(() => window.readHandoverAudio().starts[0]?.time);
    expect(opening).toBeDefined();
    // Two measures of fade followed by the eight-measure limit.
    await expect.poll(() => page.evaluate(() => window.readHandoverAudio().time), { timeout: 25_000 })
      .toBeGreaterThan(opening! + 10 * measureDuration + 0.2);
    await expect(page.locator('#intro')).toBeVisible();
    await expectSilentOutput(page, 600);
    const intervals = await page.evaluate(() => window.readIntroIntervals());
    expect(intervals).not.toContain(25);
    expect(intervals).not.toContain(40);

    await page.evaluate(() => window.resumeHandoverClock());
    await expect(page.getByRole('heading', { name: 'Give the beat a voice.' })).toBeVisible();
    await expect(page.getByRole('button', stopName)).toBeHidden();
  });

  test('pagehide clears Intro timers while the output clock is held', async ({ page }) => {
    await holdIntroOutputClock(page);
    await playFromFade(page);
    await expectAudibleOutput(page);
    expect(await page.evaluate(() => window.readIntroIntervals())).toContain(40);

    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    const intervals = await page.evaluate(() => window.readIntroIntervals());
    expect(intervals).not.toContain(25);
    expect(intervals).not.toContain(40);
    await expectSilentOutput(page, 600);
  });
});
