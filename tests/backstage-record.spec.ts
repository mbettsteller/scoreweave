import { expect, test } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { drumOutputSteps, drumOutputStepTone, expectSilentOutput, observeOutput } from './web-audio';

test('the first phone screen puts the recording invitation and Melody in reach', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  const record = page.getByRole('button', { name: 'Record my voice' });
  await expect(page.getByText('Record one “ah”. Hear it play a melody with drums.')).toBeInViewport();
  await expect(record).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Tab');
  await expect(record).toBeFocused();

  const staff = page.getByRole('img', { name: 'Your melody' });
  await expect(staff).toBeInViewport({ ratio: 1 });
  expect(await staff.evaluate(node => node.scrollWidth)).toBe(await staff.evaluate(node => node.clientWidth));

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() => staff.evaluate(node => node.clientWidth)).toBeGreaterThan(1200);
  expect(await staff.evaluate(node => node.scrollWidth)).toBe(await staff.evaluate(node => node.clientWidth));
  const measures = staff.locator('svg');
  await expect(measures).toHaveCount(2);
  await expect.poll(() => measures.first().evaluate(node => node.getBoundingClientRect().width)).toBeGreaterThan(590);
});

test('a keyboard recording becomes the two-measure Melody with drums', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await page.goto('/');

  expect(await page.evaluate(() => window.voiceMicrophoneTracks)).toEqual([]);
  await page.getByRole('button', { name: 'Record my voice' }).press('Space');
  await expect(page.getByRole('status')).toHaveText('Recording… 2');
  const started = Date.now();
  expect(await page.evaluate(() => window.voiceMicrophoneTracks?.map(track => track.readyState))).toEqual(['live']);
  await expectSilentOutput(page, 600);
  await expect(page.getByRole('status')).toHaveText('Recording… 1');
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.voiceMicrophoneTracks?.map(track => track.readyState))).toEqual(['ended']);
  expect(Date.now() - started).toBeGreaterThan(1700);

  const pitches = [
    ['C4', 261.63], ['E4', 329.63], ['G4', 392], ['A4', 440],
    ['G4', 392], ['F4', 349.23], ['D4', 293.66], ['C4', 261.63],
  ] as const;
  for (const [index, [pitch, frequency]] of pitches.entries()) {
    await page.waitForFunction(({ index, pitch, frequency }) => {
      const active = document.querySelector('#backstage-score [data-active][data-note]');
      return active?.getAttribute('data-note') === String(index + 1)
        && active.getAttribute('data-pitch') === pitch
        && window.outputLevel!() > 0.18
        && Math.abs(window.outputPitch!() - frequency) < 8;
    }, { index, pitch, frequency }, { polling: 12, timeout: 1000 });
  }

});

test('the score follows a short Voice Sound through transposition and Echo', async ({ page }) => {
  await installVoiceMicrophone(page, { frequency: 880, toneDuration: 0.14 });
  await observeOutput(page, true);
  await page.goto('/');

  const scoreCues = page.evaluate(() => new Promise<{ notes: string; time: number }[]>(resolve => {
    const score = document.querySelector('#backstage-score')!;
    const cues: { notes: string; time: number }[] = [];
    const observer = new MutationObserver(() => {
      const active = score.querySelectorAll('[data-active][data-note]');
      const notes = Array.from(active, note => note.getAttribute('data-note')).join(' ');
      if (notes === (cues.at(-1)?.notes ?? '')) return;
      cues.push({ notes, time: performance.now() });
      if (notes === '5') {
        observer.disconnect();
        resolve(cues);
      }
    });
    observer.observe(score, { attributes: true, attributeFilter: ['data-active'], subtree: true });
  }));
  await page.getByRole('button', { name: 'Record my voice' }).press('Enter');

  expect(await drumOutputStepTone(page, 0.25, 880)).toBeGreaterThan(0.15);
  expect(await drumOutputStepTone(page, 1.25, 880)).toBeLessThan(0.025);
  const echo = page.getByRole('button', { name: 'Echo', exact: true });
  await echo.press('Space');
  await expect(echo).toHaveAttribute('aria-pressed', 'true');

  const a4Frequency = 1479.98;
  expect(await drumOutputStepTone(page, 12.25, a4Frequency)).toBeGreaterThan(0.15);
  expect(await drumOutputStepTone(page, 12.75, a4Frequency)).toBeLessThan(0.025);
  expect(await drumOutputStepTone(page, 13.75, a4Frequency)).toBeGreaterThan(0.06);

  const cues = await scoreCues;
  expect(cues.map(cue => cue.notes)).toEqual(['1', '', '2', '', '3', '', '4', '', '5']);
  const firstNote = cues[1].time - cues[0].time;
  const fourthNote = cues[7].time - cues[6].time;
  expect(firstNote).toBeGreaterThan(95);
  expect(firstNote).toBeLessThan(185);
  expect(fourthNote).toBeGreaterThan(40);
  expect(fourthNote).toBeLessThan(125);
});

test('Stop silences Backstage and Play again restarts the Melody and Drum Loop', async ({ page }) => {
  await installVoiceMicrophone(page, { amplitude: 0 });
  await observeOutput(page, true);
  await page.goto('/');

  const active = page.locator('#backstage-score [data-active][data-note]');
  const stop = page.getByRole('button', { name: 'Stop', exact: true });
  await page.getByRole('button', { name: 'Record my voice' }).press('Enter');

  // A silent take leaves the drum transients independently measurable in the mix.
  const steps = await drumOutputSteps(page, 0, 16);
  for (const kick of [0, 8]) expect(steps[kick].rms).toBeGreaterThan(steps[kick + 1].rms + 0.03);
  for (const snare of [4, 12]) expect(steps[snare].attack).toBeGreaterThan(steps[snare - 1].attack + 0.0015);
  for (const offbeat of [2, 6, 10, 14]) {
    expect(steps[offbeat].attack).toBeGreaterThan(steps[offbeat - 1].attack + 0.001);
  }

  await stop.press('Enter');
  await expect(active).toHaveCount(0);
  await expectSilentOutput(page, 900);

  await page.getByRole('button', { name: 'Play again' }).press('Space');
  await expect(active).toHaveAttribute('data-note', '1');
  const [firstKick] = await drumOutputSteps(page, 0, 1);
  expect(firstKick.rms).toBeGreaterThan(0.04);

  await page.getByRole('button', { name: 'Instrument demo', exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Instrument demo' })).toBeFocused();
  await expect(active).toHaveCount(0);
  await expectSilentOutput(page);
});

test('the opening links to the Drum Loop editor, Tune and Exercises', async ({ page }) => {
  for (const [activity, title] of [
    ['Build a beat', 'Build a beat'], ['Write a tune', 'Write a tune'], ['Exercises', 'C-major phrase'],
  ]) {
    await page.goto('/');
    await page.getByRole('button', { name: activity }).press('Enter');
    await expect(page.getByRole('heading', { name: title })).toBeFocused();
  }
});

test('a take reaches the instrument demo without automatically keeping it', async ({ page }) => {
  await installVoiceMicrophone(page);
  await page.goto('/');

  await page.getByRole('button', { name: 'Record my voice' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Instrument demo', exact: true }).press('Enter');
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  await expect(demo.getByRole('button', { name: 'My voice', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const keep = demo.getByRole('button', { name: 'Keep my voice on this device' });
  await expect(keep).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Instrument demo', exact: true }).press('Enter');
  await expect(demo.getByRole('radio', { name: 'Piano' })).toBeChecked();
  await expect(keep).toBeHidden();
  await expect(demo.getByRole('group', { name: 'Kept voices' })).toBeHidden();
});
