import { expect, test } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { drumOutputStepTone, expectSilentOutput, observeOutput, outputPitch } from './web-audio';

test('Echo adds and removes an audible tail while the Drum Loop keeps time', async ({ page }) => {
  await installVoiceMicrophone(page, { frequency: 880 });
  await observeOutput(page, true);
  await page.goto('/');

  const stop = page.getByRole('button', { name: 'Stop', exact: true });
  const echo = page.getByRole('button', { name: 'Echo', exact: true });
  const active = page.locator('#backstage-score [data-active][data-note]');
  await expect(echo).toBeHidden();
  await page.getByRole('button', { name: 'Record my voice' }).press('Enter');
  await expect(stop).toBeVisible();
  await expect(echo).toHaveAttribute('aria-pressed', 'false');

  // The fourth sixteenth of each beat begins after the dry Voice Sound's gate.
  const dry = await drumOutputStepTone(page, 3, 880);
  expect(dry).toBeLessThan(0.01);
  await stop.focus();
  await page.keyboard.press('Tab');
  await expect(echo).toBeFocused();
  await expect(active).toHaveAttribute('data-note', '2');
  await page.keyboard.press('Space');
  await expect(echo).toHaveAttribute('aria-pressed', 'true');
  await expect(active).toHaveAttribute('data-note', '2', { timeout: 150 });

  const tail = await drumOutputStepTone(page, 11, 1318.51);
  expect(tail).toBeGreaterThan(0.07);
  await expect(active).toHaveAttribute('data-note', '4');
  await page.keyboard.press('Space');
  await expect(echo).toHaveAttribute('aria-pressed', 'false');
  await expect(active).toHaveAttribute('data-note', '4', { timeout: 150 });

  const dryAgain = await drumOutputStepTone(page, 19, 1318.51);
  expect(dryAgain).toBeLessThan(0.01);
  // Kick on beats three and five shares the original timeline across both toggles.
  for (const step of [8, 16]) expect(await drumOutputStepTone(page, step, 66)).toBeGreaterThan(0.02);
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
    await page.keyboard.press('Tab');
    await expect(button('Echo')).toBeFocused();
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
