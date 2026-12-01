import { expect, test, type Page } from '@playwright/test';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';
import { installVoiceMicrophone } from './voice-microphone';
import { drumOutputSteps, drumOutputStepTone, expectSilentOutput, observeOutput, outputPitch } from './web-audio';

const claps = '$: s("~ cp*2 ~ cp*2")';

async function keepClaps(page: Page, labels: { beat: string; import: string; picker: string; kept: string; picture: string }) {
  await page.getByRole('button', { name: labels.beat }).press('Enter');
  const drums = page.getByRole('region', { name: labels.beat });
  const choosingFile = page.waitForEvent('filechooser');
  await drums.getByRole('button', { name: labels.import, exact: true }).press('Enter');
  await (await choosingFile).setFiles({ name: 'claps.txt', mimeType: 'text/plain', buffer: Buffer.from(claps) });
  await drums.getByRole('group', { name: labels.picker }).getByRole('button', { name: labels.picture }).press('Enter');
  await expect(drums.getByRole('group', { name: labels.kept }).getByRole('button', { name: labels.picture })).toBeVisible();
}

test.describe('Backstage drums on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('replays a marimba edit over the opening drums with nothing kept', async ({ page }) => {
    await observeOutput(page, true);
    await page.goto('/');
    await page.getByRole('button', { name: 'Play with marimba' }).tap();
    const drums = page.getByRole('radiogroup', { name: 'Drums' });
    const opening = drums.getByRole('radio', { name: 'Opening drums' });
    await expect(drums.getByRole('radio')).toHaveCount(2);
    await expect(opening).toBeChecked();

    await page.getByRole('button', { name: 'Measure 1, beat 3, G4' }).tap();
    await page.getByRole('button', { name: 'Higher' }).tap();
    await page.getByRole('button', { name: 'Stop', exact: true }).tap();
    await expect(opening).toBeChecked();
    const none = drums.getByRole('radio', { name: 'No drums' });
    await none.tap();
    await expect(none).toBeChecked();
    await opening.tap();
    await expect(opening).toBeChecked();
    await expectSilentOutput(page, 550);
    await page.getByRole('button', { name: 'Play again' }).tap();
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();

    expect(await drumOutputStepTone(page, 0, 4 * 261.63)).toBeGreaterThan(0.06);
    expect(await drumOutputStepTone(page, 0, 70)).toBeGreaterThan(0.02);
    expect(await drumOutputStepTone(page, 8, 4 * 440)).toBeGreaterThan(0.06);
    expect(await drumOutputStepTone(page, 8, 70)).toBeGreaterThan(0.02);
  });

  test('selects a kept Drum Loop in Backstage by touch', async ({ page }) => {
    await observeOutput(page, true);
    await gotoInstrumentDemo(page);
    await keepClaps(page, { beat: 'Build a beat', import: 'Import', picker: 'Choose a picture', kept: 'Kept beats', picture: 'Dog' });
    await page.reload();

    await page.getByRole('button', { name: 'Play with marimba' }).tap();
    const drums = page.getByRole('radiogroup', { name: 'Drums' });
    await expect(drums.getByRole('radio', { name: 'Opening drums' })).toBeChecked();
    const dog = drums.getByRole('radio', { name: 'Dog' });
    await dog.tap();
    await expect(dog).toBeChecked();
    await expect(dog).toBeInViewport();
    const [clap, betweenClaps] = await drumOutputSteps(page, 22, 2);
    expect(clap.attack).toBeGreaterThan(betweenClaps.attack + 0.003);
  });
});

test.describe('Backstage drums in German', () => {
  test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

  test('tries a kept Drum Loop and no drums without moving the edited Voice Sound off the beat', async ({ page }) => {
    await installVoiceMicrophone(page, { frequency: 880, toneDuration: 0.14 });
    await observeOutput(page, true);
    await gotoInstrumentDemo(page);
    await keepClaps(page, {
      beat: 'Baue einen Beat', import: 'Importieren', picker: 'Wähle ein Bild', kept: 'Gespeicherte Beats', picture: 'Hund',
    });
    await page.reload();

    await page.getByRole('button', { name: 'Meine Stimme aufnehmen' }).press('Enter');
    const drums = page.getByRole('radiogroup', { name: 'Schlagzeug' });
    const opening = drums.getByRole('radio', { name: 'Schlagzeug vom Anfang' });
    const dog = drums.getByRole('radio', { name: 'Hund' });
    const none = drums.getByRole('radio', { name: 'Ohne Schlagzeug' });
    const stop = page.getByRole('button', { name: 'Stopp', exact: true });
    const replay = page.getByRole('button', { name: 'Erneut abspielen' });
    await expect(stop).toBeVisible();
    await expect(opening).toBeChecked();
    await expect(dog).toBeEnabled();
    await page.getByRole('button', { name: 'Takt 1, Schlag 1, C4' }).press('ArrowUp');
    await expect(page.getByRole('button', { name: 'Takt 1, Schlag 1, D4' })).toHaveAttribute('aria-pressed', 'true');
    expect(await drumOutputStepTone(page, 0.25, 880)).toBeGreaterThan(0.14);
    await opening.press('ArrowRight');
    await expect(none).toBeChecked();
    await expect(none).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(dog).toBeChecked();
    await expect(dog).toBeFocused();

    expect(await drumOutputStepTone(page, 16.25, 1318.51)).toBeGreaterThan(0.14);
    expect(await drumOutputStepTone(page, 32.25, 987.77)).toBeGreaterThan(0.14);
    const [clap, betweenClaps] = await drumOutputSteps(page, 22, 2);
    expect(clap.attack).toBeGreaterThan(betweenClaps.attack + 0.003);

    await stop.press('Enter');
    await expect(dog).toBeChecked();
    await replay.press('Enter');
    await expect(stop).toBeVisible();
    expect(await drumOutputStepTone(page, 0.25, 987.77)).toBeGreaterThan(0.14);
    const [replayClap] = await drumOutputSteps(page, 6, 1);
    expect(replayClap.attack).toBeGreaterThan(0.003);

    await dog.press('ArrowLeft');
    await expect(none).toBeChecked();
    await expect(none).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Deine Stimme', exact: true })).toBeVisible();
    expect(await drumOutputStepTone(page, 16.25, 1318.51)).toBeGreaterThan(0.14);
    expect((await drumOutputSteps(page, 22, 1))[0].rms).toBeLessThan(0.001);

    await stop.press('Enter');
    await expect(none).toBeChecked();
    await replay.press('Enter');
    await expect(stop).toBeVisible();
    expect(await drumOutputStepTone(page, 0.25, 987.77)).toBeGreaterThan(0.14);
    expect((await drumOutputSteps(page, 6, 1))[0].rms).toBeLessThan(0.001);
  });
});

test('returning to Backstage refreshes kept loops and trying them preserves kept music', async ({ page }) => {
  await installVoiceMicrophone(page);
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'My voice', exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Use it', exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Keep my voice on this device' }).press('Enter');
  await page.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Enter');
  const voices = page.getByRole('group', { name: 'Kept voices' }).getByRole('button');
  await expect(voices).toHaveAccessibleName('Cat');

  const tune = page.getByRole('region', { name: 'Write a tune' });
  const openTune = page.getByRole('button', { name: 'Write a tune' });
  const tunes = tune.getByRole('group', { name: 'Kept tunes' }).getByRole('button');
  await openTune.press('Enter');
  const first = tune.getByRole('button', { name: 'Measure 1, beat 1, C4' });
  await first.press('Space');
  await first.press('ArrowUp');
  await tune.getByRole('button', { name: 'Keep', exact: true }).press('Enter');
  const savedScore = 'Measure 1: D4, C4, C4, C4. Measure 2: C4, C4, C4, C4.';
  await expect(tunes).toHaveAccessibleName(savedScore);
  await tune.getByRole('button', { name: 'Back to instrument demo' }).press('Enter');

  const backToBackstage = page.getByRole('button', { name: 'Back to Backstage' });
  await backToBackstage.press('Enter');
  await page.getByRole('button', { name: 'Play with marimba' }).press('Enter');
  const drums = page.getByRole('radiogroup', { name: 'Drums' });
  const none = drums.getByRole('radio', { name: 'No drums' });
  await none.press('Space');
  await expect(none).toBeChecked();
  await keepClaps(page, { beat: 'Build a beat', import: 'Import', picker: 'Choose a picture', kept: 'Kept beats', picture: 'Dog' });
  await page.getByRole('region', { name: 'Build a beat' }).getByRole('button', { name: 'Back to instrument demo' }).press('Enter');
  await backToBackstage.press('Enter');
  await expect(none).toBeChecked();
  const dog = drums.getByRole('radio', { name: 'Dog' });
  await expect(dog).toBeEnabled();
  await dog.press('Space');
  await openInstrumentDemo(page);
  await backToBackstage.press('Enter');
  await expect(dog).toBeChecked();
  await page.getByRole('button', { name: 'Play again' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  const [clap] = await drumOutputSteps(page, 6, 1);
  expect(clap.attack).toBeGreaterThan(0.003);

  await page.reload();
  await openInstrumentDemo(page);
  await expect(voices).toHaveAccessibleName('Cat');
  await voices.press('Enter');
  await expect.poll(async () => Math.abs(await outputPitch(page) - 262), { intervals: [16, 32] }).toBeLessThan(8);
  await openTune.press('Enter');
  await expect(tunes).toHaveAccessibleName(savedScore);
  await tune.getByRole('button', { name: 'Back to instrument demo' }).press('Enter');
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const keptLoops = page.getByRole('group', { name: 'Kept beats' }).getByRole('button');
  await expect(keptLoops).toHaveAccessibleName('Dog');
  await keptLoops.press('Enter');
  await expect(page.getByRole('region', { name: 'Build a beat' }).locator('code').first()).toHaveText(claps);
});
