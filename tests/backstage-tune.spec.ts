import { expect, test, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { drumOutputSteps, drumOutputStepTone, expectSilentOutput, observeOutput } from './web-audio';

declare global {
  interface Window {
    delayNextMelodyRender?: boolean;
    melodySourceStarts: { when: number; offset: number; submitted: number; duration: number }[];
  }
}

async function expectSoundingBeat(page: Page, beat: number, pitch: string) {
  await page.waitForFunction(({ beat, pitch }) => {
    const active = document.querySelector('#backstage-score [data-active][data-note]');
    return active?.getAttribute('data-note') === String(beat)
      && active.getAttribute('data-pitch') === pitch;
  }, { beat, pitch }, { polling: 12, timeout: 5000 });
}

test.describe('Backstage pitch editing on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('the edited Voice Sound joins the next pass over the same Drum Loop', async ({ page }) => {
    await installVoiceMicrophone(page, { frequency: 880, toneDuration: 0.14 });
    await observeOutput(page, true);
    await page.goto('/');

    await page.getByRole('button', { name: 'Record my voice' }).tap();
    const stop = page.getByRole('button', { name: 'Stop', exact: true });
    await expect(stop).toBeVisible();
    const echo = page.getByRole('button', { name: 'Echo', exact: true });
    await echo.tap();

    const third = page.getByRole('button', { name: 'Measure 1, beat 3, G4' });
    await third.tap();
    await expect(third).toHaveAttribute('aria-pressed', 'true');
    const up = page.getByRole('button', { name: 'Higher' });
    const staff = page.getByRole('group', { name: 'Your melody', exact: true });
    const [measureBottom, nextMeasureTop] = await staff.locator('svg').evaluateAll(([first, second]) =>
      [first.getBoundingClientRect().bottom + scrollY, second.getBoundingClientRect().top + scrollY],
    );
    const controlsTop = await up.evaluate(node => node.getBoundingClientRect().top + scrollY);
    expect(await staff.evaluate(node => node.scrollWidth)).toBe(await staff.evaluate(node => node.clientWidth));
    expect(controlsTop).toBeGreaterThanOrEqual(measureBottom);
    expect(controlsTop).toBeLessThan(nextMeasureTop);

    const active = page.locator('#backstage-score [data-active][data-note]');
    await expectSoundingBeat(page, 2, 'E4');
    await up.tap();

    const edited = page.getByRole('button', { name: 'Measure 1, beat 3, A4' });
    await expect(edited).toHaveAttribute('aria-pressed', 'true');
    await expectSoundingBeat(page, 3, 'G4');
    expect(await drumOutputStepTone(page, 8.25, 1318.51)).toBeGreaterThan(0.14);

    await expectSoundingBeat(page, 5, 'G4');
    await expect(edited).toHaveAttribute('aria-pressed', 'true');
    await expectSoundingBeat(page, 3, 'A4');

    for (const [step, frequency] of [[36.25, 1108.73], [40.25, 1479.98], [44.25, 1479.98]]) {
      expect(await drumOutputStepTone(page, step, frequency)).toBeGreaterThan(0.14);
    }
    await expect(echo).toHaveAttribute('aria-pressed', 'true');
    expect(await drumOutputStepTone(page, 41.75, 1479.98)).toBeGreaterThan(0.05);
    const steps = await drumOutputSteps(page, 0, 35);
    // Compare the unchanged beginning of each measure across the live edit.
    for (const offset of [16, 32]) {
      expect(steps[offset].rms).toBeGreaterThan(0.04);
      expect(steps[offset + 2].attack).toBeGreaterThan(steps[offset + 1].attack + 0.001);
    }

    await stop.tap();
    await expect(active).toHaveCount(0);
    await expectSilentOutput(page, 650);

    await page.getByRole('button', { name: 'Play again' }).tap();
    await expectSoundingBeat(page, 1, 'C4');
    expect(await drumOutputStepTone(page, 8.25, 1479.98)).toBeGreaterThan(0.14);

    await page.getByRole('button', { name: 'Instrument demo', exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Instrument demo' })).toBeVisible();
    await expectSilentOutput(page, 650);

    await page.getByRole('button', { name: 'Write a tune' }).tap();
    await expect(page.getByRole('heading', { name: 'Write a tune' })).toBeVisible();
    await expect(page.locator('#tune-staff button.staff-note').filter({ visible: true })).toHaveCount(8);
    await expect(page.locator('#tune-staff button.staff-note[aria-label$=", C4"]')).toHaveCount(8);
  });
});

test('Skip lets a learner edit with marimba and the ready Drum Loop on a fresh page', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page, true);
  await page.goto('/');

  await page.getByRole('button', { name: 'Play with marimba' }).press('Enter');
  await expectSoundingBeat(page, 1, 'C4');
  const fifth = page.getByRole('button', { name: 'Measure 2, beat 1, G4' });
  await fifth.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Measure 2, beat 1, F4' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Lower' })).toHaveText('↓ Lower');
  expect(await drumOutputStepTone(page, 16, 4 * 349.23)).toBeGreaterThan(0.06);
  expect(await drumOutputStepTone(page, 16, 70)).toBeGreaterThan(0.02);
  expect(await page.evaluate(() => window.voiceMicrophoneTracks)).toEqual([]);
});

test('a late Melody render leaves the current Measure in time with the Drum Loop', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'The injected stall needs an audio clock that advances during a blocked JavaScript task.');
  await page.addInitScript(() => {
    window.melodySourceStarts = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration?: number) {
      if (this.buffer) {
        window.melodySourceStarts.push({ when, offset, submitted: this.context.currentTime, duration: this.buffer.duration });
      }
      return Reflect.apply(start, this, duration === undefined ? [when, offset] : [when, offset, duration]);
    };
    const createBuffer = BaseAudioContext.prototype.createBuffer;
    BaseAudioContext.prototype.createBuffer = function (channels, length, sampleRate) {
      if (window.delayNextMelodyRender && length / sampleRate > 4 && length / sampleRate < 5) {
        window.delayNextMelodyRender = false;
        const resumeAt = performance.now() + 620;
        // The audio thread keeps rendering while this buffer delays JavaScript.
        while (performance.now() < resumeAt) { /* wait for the boundary to pass */ }
      }
      return Reflect.apply(createBuffer, this, [channels, length, sampleRate]);
    };
  });
  await page.goto('/');

  await page.getByRole('button', { name: 'Play with marimba' }).press('Enter');
  await page.getByRole('button', { name: 'Measure 2, beat 1, G4' }).press('Enter');
  await expectSoundingBeat(page, 4, 'A4');
  await page.evaluate(() => { window.delayNextMelodyRender = true; });
  await page.getByRole('button', { name: 'Higher' }).press('Enter');

  expect(await page.evaluate(() => window.delayNextMelodyRender)).toBe(false);
  const starts = await page.evaluate(() => window.melodySourceStarts);
  expect(starts).toHaveLength(3);
  const [initial, drums, replacement] = starts;
  expect(drums.when).toBe(initial.when);
  expect(initial.duration).toBeCloseTo(2 * drums.duration, 4);
  expect(replacement.when).toBeGreaterThan(replacement.submitted);
  expect(replacement.when - drums.when).toBeCloseTo(2 * drums.duration, 4);
  expect(replacement.offset).toBe(0);
  await expectSoundingBeat(page, 5, 'G4');
  await expectSoundingBeat(page, 5, 'A4');
});

test.describe('German Backstage pitch controls', () => {
  test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

  test('after microphone denial the keyboard moves a marimba note within C4–C5', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await installVoiceMicrophone(page, { refuseFirst: true });
    await observeOutput(page, true);
    await page.goto('/');

    await page.getByRole('button', { name: 'Meine Stimme aufnehmen' }).press('Enter');
    await expect(page.getByRole('status')).toContainText('Kein Zugriff auf das Mikrofon.');
    await page.getByRole('button', { name: 'Takt 1, Schlag 1, C4' }).press('ArrowDown');
    const down = page.getByRole('button', { name: 'Tiefer' });
    const up = page.getByRole('button', { name: 'Höher' });
    await expect(down).toBeDisabled();
    await expect(down).toHaveText('↓ Tiefer');
    await expect(up).toHaveText('↑ Höher');

    const fifthBeat = page.getByRole('button', { name: /Takt 2, Schlag 1, / });
    await fifthBeat.press('ArrowDown');
    await expect(fifthBeat).toHaveAccessibleName('Takt 2, Schlag 1, F4');
    expect(await drumOutputStepTone(page, 16, 4 * 349.23)).toBeGreaterThan(0.06);
    expect(await drumOutputStepTone(page, 16, 70)).toBeGreaterThan(0.02);

    await fifthBeat.press('ArrowUp');
    await fifthBeat.press('ArrowUp');
    await fifthBeat.press('ArrowUp');
    await expect(fifthBeat).toHaveAccessibleName('Takt 2, Schlag 1, H4');
    await fifthBeat.press('ArrowUp');
    await fifthBeat.press('ArrowUp');
    await expect(fifthBeat).toHaveAccessibleName('Takt 2, Schlag 1, C5');
    await expect(fifthBeat).toBeFocused();
    await expect(up).toBeDisabled();
    await fifthBeat.press('ArrowDown');
    await expect(fifthBeat).toHaveAccessibleName('Takt 2, Schlag 1, H4');
    expect(await page.evaluate(() => window.voiceMicrophoneTracks)).toEqual([]);
  });
});

test('focus returns to the edited Beat when Lower reaches C4', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play with marimba' }).press('Enter');
  const second = page.getByRole('button', { name: /Measure 1, beat 2, / });
  await second.press('Enter');
  const down = page.getByRole('button', { name: 'Lower' });
  await down.press('Space');
  await expect(second).toHaveAccessibleName('Measure 1, beat 2, D4');
  await expect(down).toBeFocused();
  await page.keyboard.press('Space');
  await expect(second).toHaveAccessibleName('Measure 1, beat 2, C4');
  await expect(down).toBeDisabled();
  await expect(second).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(second).toHaveAccessibleName('Measure 1, beat 2, D4');
});

test('applying Echo while a pitch edit is pending preserves both handoffs', async ({ page }) => {
  await installVoiceMicrophone(page, { frequency: 880, toneDuration: 0.14 });
  await observeOutput(page, true);
  await page.goto('/');

  await page.getByRole('button', { name: 'Record my voice' }).press('Enter');
  await expectSoundingBeat(page, 1, 'C4');
  await page.getByRole('button', { name: 'Measure 2, beat 1, G4' }).press('ArrowUp');
  await page.getByRole('button', { name: 'Echo', exact: true }).press('Space');

  expect(await drumOutputStepTone(page, 4.25, 1108.73)).toBeGreaterThan(0.14);
  expect(await drumOutputStepTone(page, 5.75, 1108.73)).toBeGreaterThan(0.05);
  expect(await drumOutputStepTone(page, 16.25, 1479.98)).toBeGreaterThan(0.14);
  expect(await drumOutputStepTone(page, 17.75, 1479.98)).toBeGreaterThan(0.05);
});
