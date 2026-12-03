import { expect, test, type Page } from '@playwright/test';
import { handOverToBackstage } from '../src/intro/hand-over';
import { installVoiceMicrophone } from './voice-microphone';
import { expectSilentOutput, observeOutput } from './web-audio';

const measureDuration = 4 * 60 / 112;
const stopName = { name: 'Stop', exact: true } as const;

test('hands Backstage the running playback and its audible clock after closing the Intro view', () => {
  const calls: string[] = [];
  const cutoffs: number[] = [];
  handOverToBackstage({
    context: { currentTime: 12, state: 'running', baseLatency: 0.02, outputLatency: 0.08 },
    startTime: 11,
    stopAt: time => cutoffs.push(time),
    stop: () => calls.push('stop playback'),
  }, () => calls.push('close Intro view'), {
    open(focus, beat) {
      expect(focus).toBe(false);
      expect(beat?.startTime).toBe(11);
      expect(beat?.outputTime()).toBeCloseTo(11.9, 10);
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
  }
}

async function startFromFade(page: Page) {
  await page.addInitScript(() => {
    Reflect.set(window, '__introStart', 'fade');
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
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Give the beat a voice.' })).toBeVisible();
  await expect(page.locator('#intro')).toBeHidden();
  await expect(page.getByRole('button', stopName)).toBeVisible();
}

function expectAudibleOutput(page: Page) {
  return expect.poll(() => page.evaluate(() => window.outputLevel!())).toBeGreaterThan(0.015);
}

test.describe('Intro continues into Backstage', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test.fixme(true, 'Enable once ticket 02 and its Intro handover wiring land.');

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

  test('Marimba starts both Backstage sources on the next measure of the Intro beat', async ({ page }) => {
    await startFromFade(page);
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

  test('the beat stops after eight measures when Backstage is left idle', async ({ page }) => {
    test.setTimeout(40_000);
    await startFromFade(page);
    const openedAt = await page.evaluate(() => window.readHandoverAudio().time);
    expect(openedAt).toBeDefined();
    await expectAudibleOutput(page);

    await expect(page.getByRole('button', stopName)).toBeHidden({ timeout: 20_000 });
    const endedAt = await page.evaluate(() => window.readHandoverAudio().time);
    expect(endedAt).toBeDefined();
    expect(Math.abs(endedAt! - openedAt! - 8 * measureDuration)).toBeLessThan(0.4);
    await expectSilentOutput(page, 600);
  });

  test('opening a Backstage activity silences the inherited beat', async ({ page }) => {
    await startFromFade(page);
    await expectAudibleOutput(page);

    await page.getByRole('button', { name: 'Code', exact: true }).click();
    await expect(page.locator('#learning-editor')).toBeVisible();
    await expect(page.locator('#backstage')).toBeHidden();
    await expectSilentOutput(page, 600);
  });
});
