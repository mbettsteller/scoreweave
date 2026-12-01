import { expect, test } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { drumOutputStepTone, expectSilentOutput, observeOutput, outputPitch } from './web-audio';

test('switches among four audible Voice Sound effects at note onsets over the same Drum Loop', async ({ page }) => {
  await installVoiceMicrophone(page, { frequency: 880, toneDuration: 0.14 });
  await observeOutput(page, true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const effects = page.getByRole('group', { name: 'Effect', exact: true });
  const selected = effects.getByRole('button', { pressed: true });
  const waitForBeat = (beat: string) => page.waitForFunction(beat =>
    document.querySelector('#backstage-score [data-active][data-note]')?.getAttribute('data-note') === beat,
  beat, { polling: 12 });
  const tone = (step: number, frequency: number) => drumOutputStepTone(page, step, frequency);

  await expect(effects).toBeHidden();
  await button('Record my voice').press('Enter');
  await expect(button('Stop')).toBeVisible();
  await expect(effects.getByRole('button')).toHaveText(['Original', 'Robot', 'Big hall', 'Echo']);
  await expect(selected).toHaveText('Original');
  const background = (name: string) => button(name).evaluate(element => getComputedStyle(element).backgroundColor);
  const selectedBackground = await background('Original');
  const unselectedBackground = await background('Robot');
  expect(selectedBackground).not.toBe(unselectedBackground);
  // The recorded 880 Hz tone transposes with the pitches on the staff.
  const e4 = 1108.73;
  const g4 = 1318.51;
  const a4 = 1479.98;
  const f4 = 1174.66;
  const d4 = 987.77;
  const c4 = 880;
  const modulation = 55;

  await button('Stop').focus();
  await page.keyboard.press('Tab');
  await expect(button('Original')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button('Robot')).toBeFocused();
  await waitForBeat('2');
  await page.keyboard.press('Space');
  await expect(selected).toHaveText('Robot');
  expect(await background('Robot')).toBe(selectedBackground);
  expect(await background('Original')).toBe(unselectedBackground);
  // The sounding E4 stays dry. The following G4 gains Robot's sideband.
  expect(await tone(4.5, e4)).toBeGreaterThan(0.15);
  expect(await tone(4.5, e4 + modulation)).toBeLessThan(0.02);
  expect(await tone(8.3, g4)).toBeGreaterThan(0.15);
  expect(await tone(8.3, g4 + modulation)).toBeGreaterThan(0.04);

  await waitForBeat('4');
  await button('Big hall').press('Space');
  await expect(selected).toHaveText('Big hall');
  // The A4 in progress stays short. The following G4 gains Big hall's tail
  // before Echo's first delay would be audible.
  expect(await tone(13.1, a4)).toBeLessThan(0.02);
  expect(await tone(17.1, g4)).toBeGreaterThan(0.015);

  await waitForBeat('6');
  await button('Echo').press('Space');
  await expect(selected).toHaveText('Echo');
  expect(await tone(21.1, f4)).toBeGreaterThan(0.015);
  expect(await tone(25.1, d4)).toBeLessThan(0.015);
  expect(await tone(25.75, d4)).toBeGreaterThan(0.06);

  await waitForBeat('8');
  await button('Original').press('Space');
  await expect(selected).toHaveText('Original');
  expect(await tone(29.75, c4)).toBeGreaterThan(0.06);
  expect(await tone(32.3, c4)).toBeGreaterThan(0.15);
  expect(await tone(33.75, c4)).toBeLessThan(0.015);
  for (const step of [8, 16, 24, 32]) expect(await tone(step, 66)).toBeGreaterThan(0.02);

  await button('Big hall').press('Space');
  await waitForBeat('2');
  await button('Stop').press('Enter');
  await expectSilentOutput(page, 600);
  await button('Play again').press('Enter');
  await expect(selected).toHaveText('Big hall');
  await waitForBeat('2');
  await button('Instrument demo').press('Enter');
  await expectSilentOutput(page, 600);
});

test.describe('German Backstage controls', () => {
  test.use({ locale: 'de-DE' });

  test('another take replaces the playing Voice Sound and preserves the kept one', async ({ page }) => {
    await installVoiceMicrophone(page, { subsequentFrequency: 587.33 });
    await observeOutput(page, true);
    await page.goto('/');

    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const stop = button('Stopp');
    const retake = button('Nochmal aufnehmen');
    const cat = page.getByRole('group', { name: 'Gespeicherte Stimmen' }).getByRole('button', { name: 'Katze' });
    await button('Meine Stimme aufnehmen').press('Enter');
    await expect(stop).toBeVisible();
    await button('Instrumenten-Demo').press('Enter');
    await button('Meine Stimme auf diesem Gerät behalten').press('Space');
    await page.getByRole('group', { name: 'Wähle ein Bild' }).getByRole('button', { name: 'Katze' }).press('Enter');
    await expect(cat).toHaveAttribute('aria-pressed', 'true');
    await button('Zurück zu Backstage').press('Enter');

    await button('Erneut abspielen').press('Space');
    await expect(stop).toBeFocused();
    await expect.poll(() => outputPitch(page), { intervals: [16, 32] }).toBeGreaterThan(250);
    for (const effect of ['Original', 'Roboter', 'Große Halle', 'Echo']) {
      await page.keyboard.press('Tab');
      await expect(button(effect)).toBeFocused();
    }
    await page.keyboard.press('Tab');
    await expect(retake).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page.getByRole('status')).toHaveText('Aufnahme… 2');
    expect(await page.evaluate(() => window.voiceMicrophoneTracks?.map(track => track.readyState))).toEqual(['ended', 'live']);
    await expectSilentOutput(page, 700);
    await expect(stop).toBeFocused();
    expect(await page.evaluate(() => window.voiceMicrophoneTracks?.map(track => track.readyState))).toEqual(['ended', 'ended']);
    await expect.poll(async () => Math.abs(await outputPitch(page) - 587.33), {
      intervals: [16, 32], timeout: 1000,
    }).toBeLessThan(8);
    expect(await drumOutputStepTone(page, 0, 66)).toBeGreaterThan(0.02);

    await button('Instrumenten-Demo').press('Enter');
    await expect(button('Meine Stimme auf diesem Gerät behalten')).toBeVisible();
    await expect(cat).toHaveAttribute('aria-pressed', 'false');
    await cat.press('Space');
    await expect.poll(async () => Math.abs(await outputPitch(page) - 261.63), {
      intervals: [16, 32], timeout: 1000,
    }).toBeLessThan(8);
  });
});

test.describe('Backstage effects on a German phone', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 844 } });

  test('selects each localized Voice Sound effect by touch', async ({ page }) => {
    await installVoiceMicrophone(page);
    await page.goto('/');

    const effects = page.getByRole('group', { name: 'Effekt', exact: true });
    const selected = effects.getByRole('button', { pressed: true });
    await page.getByRole('button', { name: 'Meine Stimme aufnehmen', exact: true }).tap();
    await expect(selected).toHaveText('Original');
    for (const name of ['Roboter', 'Große Halle', 'Echo', 'Original']) {
      const choice = effects.getByRole('button', { name, exact: true });
      await expect(choice).toBeInViewport({ ratio: 1 });
      await choice.tap();
      await expect(selected).toHaveText(name);
    }
  });
});

test('another take starts a new Voice Sound after Stop', async ({ page }) => {
  await installVoiceMicrophone(page, { subsequentFrequency: 587.33 });
  await observeOutput(page);
  await page.goto('/');

  const stop = page.getByRole('button', { name: 'Stop', exact: true });
  const retake = page.getByRole('button', { name: 'Another take', exact: true });
  await expect(retake).toBeHidden();
  await page.getByRole('button', { name: 'Record my voice' }).press('Enter');
  await stop.press('Space');
  await expect(page.getByRole('button', { name: 'Play again' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Echo', exact: true })).toBeHidden();
  await page.keyboard.press('Tab');
  await expect(retake).toBeFocused();
  await page.keyboard.press('Space');

  await expect(page.getByRole('status')).toHaveText('Recording… 2');
  await expect(stop).toBeVisible();
  expect(await page.evaluate(() => window.voiceMicrophoneTracks?.map(track => track.readyState))).toEqual(['ended', 'ended']);
  await expect.poll(async () => Math.abs(await outputPitch(page) - 587.33), {
    intervals: [16, 32], timeout: 1000,
  }).toBeLessThan(8);
});
