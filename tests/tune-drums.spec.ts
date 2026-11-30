import { expect, test, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { drumOutputSteps, drumOutputStepTone, expectPianoPitch, observeOutput } from './web-audio';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';

async function keepDrumLoop(page: Page, picture: string, code: string) {
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const choosingFile = page.waitForEvent('filechooser');
  await drums.getByRole('button', { name: 'Import', exact: true }).press('Enter');
  await (await choosingFile).setFiles({
    name: 'drums.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(code),
  });
  await drums.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: picture }).press('Enter');
  await expect(drums.getByRole('group', { name: 'Kept beats' }).getByRole('button', { name: picture })).toBeVisible();
}

test('offers only No drums on a device without kept Drum Loops', async ({ page }) => {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');

  const drums = page.getByRole('radiogroup', { name: 'Drums' });
  await expect(drums.getByRole('radio')).toHaveCount(1);
  await expect(drums.getByRole('radio', { name: 'No drums' })).toBeChecked();
});

test('changes kept Drum Loops and removes drums on the Tune’s next Measure', async ({ page }) => {
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  await keepDrumLoop(page, 'Cat', '$: s("hh*2 ~ hh*2 ~")');
  await keepDrumLoop(page, 'Dog', '$: s("~ cp*2 ~ cp*2")');
  await page.reload();
  await openInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');

  const drums = page.getByRole('radiogroup', { name: 'Drums' });
  const none = drums.getByRole('radio', { name: 'No drums' });
  const cat = drums.getByRole('radio', { name: 'Cat' });
  const dog = drums.getByRole('radio', { name: 'Dog' });
  await expect(none).toBeChecked();
  await expect(cat).toBeVisible();
  await expect(dog).toBeEnabled();
  await expect(cat).toBeEnabled();

  // The piano starts the observer's sixteenth-note grid at 112 BPM.
  expect(await drumOutputStepTone(page, 0, 261.63)).toBeGreaterThan(0.01);
  await none.focus();
  await none.press('ArrowRight');
  await expect(cat).toBeChecked();

  const baseline = await drumOutputSteps(page, 0, 16);
  const attacks = async (start: number) =>
    (await drumOutputSteps(page, start, 16)).flatMap(({ attack }, step) =>
      step % 4 !== 0 && attack > baseline[step].attack + 0.003 ? [step] : []);
  const [firstHat] = await drumOutputSteps(page, 18, 1);
  expect(firstHat.attack).toBeGreaterThan(baseline[2].attack + 0.003);
  await cat.press('ArrowRight');
  await expect(dog).toBeChecked();

  expect(await attacks(16)).toEqual([2, 10]);
  const [firstClap] = await drumOutputSteps(page, 38, 1);
  expect(firstClap.attack).toBeGreaterThan(baseline[6].attack + 0.003);
  await none.press('Space');
  await expect(none).toBeChecked();

  expect(await attacks(32)).toEqual([6, 14]);
  expect(await attacks(48)).toEqual([]);
  for (const step of [16, 32, 48]) {
    expect(await drumOutputStepTone(page, step, 261.63)).toBeGreaterThan(0.01);
  }

  const tune = page.getByRole('region', { name: 'Write a tune' });
  await tune.getByRole('button', { name: 'Back to instrument demo' }).press('Enter');
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  await expect(none).toBeChecked();
});

test('Before and After start the selected Drum Loop with the Tune for two Measures', async ({ page }) => {
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  await keepDrumLoop(page, 'Cat', '$: s("bd ~")');
  await page.reload();
  await openInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');

  const tune = page.getByRole('region', { name: 'Write a tune' });
  await tune.getByRole('radio', { name: 'Cat' }).check();
  await tune.getByRole('switch', { name: 'Measure 1, beat 2, C4' }).press('Space');

  for (const version of ['Before', 'After']) {
    await tune.getByRole('button', { name: version, exact: true }).press('Enter');
    for (const step of [0, 16]) {
      expect(await drumOutputStepTone(page, step, 70)).toBeGreaterThan(0.035);
      expect(await drumOutputStepTone(page, step, 261.63)).toBeGreaterThan(0.01);
    }
    // The downbeat window includes 4 ms before the boundary, where the piano can still release.
    const [nextDownbeat, afterBoundary] = await drumOutputSteps(page, 32, 2);
    expect(nextDownbeat.rms).toBeLessThan(0.005);
    expect(afterBoundary.rms).toBeLessThan(0.001);
  }
});

test('uses an instrument and Drum Loop chosen while the starting piano loads', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  await keepDrumLoop(page, 'Cat', '$: s("~ cp")');
  await page.reload();
  await openInstrumentDemo(page);

  let releasePiano!: () => void;
  const pianoReady = new Promise<void>(resolve => { releasePiano = resolve; });
  await page.route(/\/piano-c4(?:-[^/]+)?\.wav$/, async route => {
    await pianoReady;
    await route.continue();
  });

  try {
    await page.getByRole('button', { name: 'My voice', exact: true }).click();
    await page.getByRole('button', { name: 'Use it', exact: true }).click();
    await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
    const tune = page.getByRole('region', { name: 'Write a tune' });
    await tune.getByRole('button', { name: 'Measure 1, beat 1, C4' }).press('Space');
    const up = tune.getByRole('button', { name: 'Move note up' });
    for (let i = 0; i < 4; i++) await up.press('Space');
    await expect(tune.getByRole('button', { name: 'Measure 1, beat 1, G4' })).toBeVisible();
    await tune.getByRole('radio', { name: 'Cat' }).check();
    await tune.getByRole('radio', { name: 'My voice' }).check();
    releasePiano();
    await expect(tune.locator('[data-beat="1"][data-active]')).toBeVisible();
    // The test microphone supplies a sine wave. The piano also has strong overtones.
    const fundamental = await drumOutputStepTone(page, 0, 392);
    const overtone = await drumOutputStepTone(page, 0, 784);
    expect(fundamental).toBeGreaterThan(overtone * 8);
    const [voiceOnly, , , , withClap] = await drumOutputSteps(page, 4, 5);
    expect(withClap.attack).toBeGreaterThan(voiceOnly.attack + 0.003);
  } finally {
    releasePiano();
  }
});

test('a cold kept Drum Loop becomes selectable in time for the next Measure', async ({ page }) => {
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  await keepDrumLoop(page, 'Dog', '$: s("~ cp*2 ~ cp*2")');
  await page.reload();
  await openInstrumentDemo(page);

  let releaseClap!: () => void;
  const clapReady = new Promise<void>(resolve => { releaseClap = resolve; });
  await page.route(/\/cp(?:-[^/]+)?\.wav$/, async route => {
    await clapReady;
    await route.continue();
  });

  try {
    await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
    const drums = page.getByRole('radiogroup', { name: 'Drums' });
    const dog = drums.getByRole('radio', { name: 'Dog' });
    const none = drums.getByRole('radio', { name: 'No drums' });
    await expect(none).toBeChecked();
    await expect(none).toBeEnabled();
    await expect(dog).toBeDisabled();
    await expectPianoPitch(page, 261.63);
    await drumOutputSteps(page, 16, 1);
    await expect(dog).toBeDisabled();

    releaseClap();
    await expect(dog).toBeEnabled();
    await dog.check();
    const [pianoOnly] = await drumOutputSteps(page, 22, 1);
    const [withClap] = await drumOutputSteps(page, 38, 1);
    expect(withClap.attack).toBeGreaterThan(pianoOnly.attack + 0.003);
  } finally {
    releaseClap();
  }
});

test('retries preparing a kept Drum Loop after a sample request fails', async ({ page }) => {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  await keepDrumLoop(page, 'Dog', '$: s("cp")');
  await page.reload();
  await openInstrumentDemo(page);
  await page.route(/\/cp(?:-[^/]+)?\.wav$/, route => route.fulfill({ status: 503 }), { times: 1 });
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');

  const tune = page.getByRole('region', { name: 'Write a tune' });
  const dog = tune.getByRole('radio', { name: 'Dog' });
  const error = tune.getByText('Audio playback failed. Try again.');
  await expect(error).toBeVisible();
  await expect(dog).toBeDisabled();
  await expect(tune.getByRole('radio', { name: 'No drums' })).toBeChecked();

  await tune.getByRole('button', { name: 'Play', exact: true }).press('Enter');
  await expect(error).toBeHidden();
  await dog.check();
  await expect(dog).toBeChecked();
});
