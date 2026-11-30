import { expect, test, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { drumOutputStepTone, drumOutputSteps, expectPianoPitch, expectSilentOutput, observeOutput, outputPitch } from './web-audio';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';

test('the Melody is optional over the Drum Loop and stops on returning to the demo', async ({ page }) => {
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  await demo.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const melody = drums.getByRole('checkbox', { name: 'Melody' });
  const c4 = 261.63;
  await expect(melody).not.toBeChecked();
  await expect(drums.getByRole('radio', { name: 'My voice' })).toHaveCount(0);
  const kickC4 = await drumOutputStepTone(page, 0, c4);
  const kickLow = await drumOutputStepTone(page, 0, 70);

  await expect(melody).toBeEnabled();
  await melody.press('Space');
  await expect(melody).toBeChecked();
  await expect(drums.getByRole('radio', { name: 'Piano' })).toBeChecked();
  await drums.getByRole('button', { name: 'Play' }).press('Enter');
  await expectPianoPitch(page, 262);
  const firstC4 = await drumOutputStepTone(page, 0, c4);
  expect(firstC4).toBeGreaterThan(kickC4 + 0.035);
  expect(await drumOutputStepTone(page, 0, 70)).toBeGreaterThan(kickLow * 0.6);
  await drumOutputSteps(page, 32, 1);
  expect(await drumOutputStepTone(page, 64, c4)).toBeCloseTo(firstC4, 2);

  await drums.getByRole('button', { name: 'Back to instrument demo' }).press('Enter');
  await expect(demo).toBeVisible();
  await expectSilentOutput(page, 700);
});

test('cold Melody waits for its buffer while the kick starts and joins at the next measure', async ({ page }) => {
  await observeOutput(page, true);
  let releasePiano!: () => void;
  const pianoReady = new Promise<void>(resolve => { releasePiano = resolve; });
  let pianoRequested = false;
  await page.route(/demo-piano(?:-[^/]+)?\.wav$/, async route => {
    pianoRequested = true;
    await pianoReady;
    await route.continue();
  });

  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const melody = drums.getByRole('checkbox', { name: 'Melody' });
  try {
    const [kick] = await drumOutputSteps(page, 0, 1);
    expect(kick.rms).toBeGreaterThan(0.05);
    await expect(melody).toBeDisabled({ timeout: 1000 });
    await expect.poll(() => pianoRequested, { timeout: 1000 }).toBe(true);
  } finally {
    releasePiano();
  }

  const kickC4 = await drumOutputStepTone(page, 0, 261.63);
  await expect(melody).toBeEnabled();
  await melody.press('Space');
  await expect(melody).toBeChecked();
  expect(await drumOutputStepTone(page, 16, 261.63)).toBeGreaterThan(kickC4 + 0.035);
});

async function hearVoiceOverDrums(page: Page) {
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const voice = drums.getByRole('radio', { name: 'My voice' });
  await expect(voice).toBeVisible();
  await voice.press('Space');
  await expect(voice).toBeChecked();
  const melody = drums.getByRole('checkbox', { name: 'Melody' });
  await expect(melody).toBeEnabled();
  await melody.press('Space');
  await drums.getByRole('button', { name: 'Play' }).press('Enter');
  // Listen after the first kick on G4 has decayed enough for the sung note to dominate.
  await expect.poll(async () => Math.abs(await outputPitch(page) - 392), {
    intervals: [16, 32], timeout: 1500,
  }).toBeLessThan(8);
  await drums.getByRole('button', { name: 'Back to instrument demo' }).press('Enter');
}

test('the Drum Loop plays a session Voice Sound and finds the kept sound again after reload', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  await demo.getByRole('button', { name: 'My voice', exact: true }).press('Space');
  await demo.getByRole('button', { name: 'Use it' }).press('Enter');

  await hearVoiceOverDrums(page);
  expect(await page.evaluate(() => window.voiceMicrophoneTracks?.map(track => track.readyState)))
    .toEqual(['ended']);

  await demo.getByRole('button', { name: 'Keep my voice on this device' }).press('Space');
  await demo.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Enter');
  await expect(demo.getByRole('group', { name: 'Kept voices' })).toBeVisible();

  await page.reload();

  await openInstrumentDemo(page);
  await expect(demo.getByRole('radio', { name: 'Piano' })).toBeChecked();
  await hearVoiceOverDrums(page);
  expect(await page.evaluate(() => window.voiceMicrophoneTracks)).toEqual([]);
});

test.describe('German touch Melody controls', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('Marimba enters on a kick at the next measure and leaves on a later measure', async ({ page }) => {
    await observeOutput(page, true);
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Baue einen Beat' }).tap();
    const drums = page.getByRole('region', { name: 'Baue einen Beat' });
    const melody = drums.getByRole('checkbox', { name: 'Melodie' });
    const marimba = drums.getByRole('radio', { name: 'Marimba' });
    const c4 = 261.63;
    const e4 = 329.63;

    const [kick] = await drumOutputSteps(page, 0, 1);
    const kickC4 = await drumOutputStepTone(page, 0, c4);
    await marimba.tap();
    await expect(marimba).toBeChecked();
    await melody.tap();
    await expect(melody).toBeChecked();

    expect(await drumOutputStepTone(page, 3, e4)).toBeLessThan(0.01);
    const [kickWithMarimba] = await drumOutputSteps(page, 16, 1);
    expect(await drumOutputStepTone(page, 16, c4)).toBeGreaterThan(kickC4 + 0.1);
    const kickLow = await drumOutputStepTone(page, 0, 70);
    expect(await drumOutputStepTone(page, 16, 70)).toBeGreaterThan(kickLow * 0.6);
    expect(kickWithMarimba.rms).toBeGreaterThan(kick.rms);

    await melody.tap();
    await expect(melody).not.toBeChecked();
    expect(await drumOutputStepTone(page, 19, e4)).toBeGreaterThan(0.1);
    const [nextKick] = await drumOutputSteps(page, 32, 1);
    expect(nextKick.rms).toBeCloseTo(kick.rms, 2);
    expect(await drumOutputStepTone(page, 32, c4)).toBeCloseTo(kickC4, 2);
  });
});
