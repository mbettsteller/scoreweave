import { expect, test, type Page } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { drumOutputStepTone, expectSilentOutput, observeOutput } from './web-audio';

async function expectMarimbaAndDrums(page: Page) {
  const melody = [261.63, 329.63, 392, 440, 392, 349.23, 293.66, 261.63];
  for (const [beat, frequency] of melody.entries()) {
    expect(await drumOutputStepTone(page, beat * 4, frequency)).toBeGreaterThan(0.12);
  }
  // The marimba's fourth partial distinguishes its attack from the sine-wave Voice Sound.
  expect(await drumOutputStepTone(page, 4, 4 * 329.63)).toBeGreaterThan(0.06);
  await expectKick(page, 0);
  await expectKick(page, 16);
}

async function expectKick(page: Page, step: number) {
  // The low kick arrives at the start of the measure, then decays before the next sixteenth.
  const attack = await drumOutputStepTone(page, step, 70);
  expect(attack).toBeGreaterThan(0.02);
  expect(attack).toBeGreaterThan(await drumOutputStepTone(page, step + 1, 70) + 0.012);
}

test('keyboard Skip plays the Backstage Melody on marimba with drums without opening the microphone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installVoiceMicrophone(page);
  await observeOutput(page, true);
  await page.goto('/');

  const record = page.getByRole('button', { name: 'Record my voice' });
  await expect(record).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(record).toBeFocused();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('button', { name: 'Play with marimba' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Marimba with drums' })).toBeVisible();
  await expectMarimbaAndDrums(page);
  expect(await page.evaluate(() => window.voiceMicrophoneTracks)).toEqual([]);

  const stop = page.getByRole('button', { name: 'Stop', exact: true });
  await stop.press('Enter');
  await expectSilentOutput(page, 650);
  await page.getByRole('button', { name: 'Play again' }).press('Space');
  const active = page.locator('#backstage-score [data-active][data-note]');
  await expect(active).toHaveAttribute('data-pitch', 'C4');
  expect(await drumOutputStepTone(page, 0, 4 * 261.63)).toBeGreaterThan(0.06);
  await expectKick(page, 0);
});

test.describe('Backstage with German controls', () => {
  test.use({ locale: 'de-DE' });

  test('denying microphone access explains why the Melody plays on marimba with drums', async ({ page }) => {
    await installVoiceMicrophone(page, { refuseFirst: true });
    await observeOutput(page, true);
    await page.goto('/');

    await page.getByRole('button', { name: 'Meine Stimme aufnehmen' }).press('Enter');
    await expect(page.getByRole('status')).toHaveText('Kein Zugriff auf das Mikrofon. Die Marimba spielt die Melodie.');
    await expect(page.getByRole('heading', { name: 'Marimba zum Beat' })).toBeVisible();
    await expectMarimbaAndDrums(page);
    await expect(page.getByRole('status')).toContainText('Kein Zugriff auf das Mikrofon.');

    await page.getByRole('button', { name: 'Stopp', exact: true }).press('Enter');
    await expectSilentOutput(page, 650);
    await page.getByRole('button', { name: 'Erneut abspielen' }).press('Space');
    const active = page.locator('#backstage-score [data-active][data-note]');
    await expect(active).toHaveAttribute('data-pitch', 'C4');
    expect(await drumOutputStepTone(page, 0, 4 * 261.63)).toBeGreaterThan(0.06);
    await expectKick(page, 0);
  });

  test('a successful retry replaces the marimba with the recorded Voice Sound over the drums', async ({ page }) => {
    await installVoiceMicrophone(page, { refuseFirst: true, subsequentFrequency: 300 });
    await observeOutput(page, true);
    await page.goto('/');

    const record = page.getByRole('button', { name: 'Meine Stimme aufnehmen' });
    await record.press('Enter');
    await expect(page.getByRole('heading', { name: 'Marimba zum Beat' })).toBeVisible();
    expect(await drumOutputStepTone(page, 0, 4 * 261.63)).toBeGreaterThan(0.06);

    await record.press('Space');
    await expect(page.getByRole('status')).toHaveText('Aufnahme… 2');
    await expectSilentOutput(page, 650);
    await expect(page.getByRole('heading', { name: 'Deine Stimme zum Beat' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stopp', exact: true })).toBeFocused();
    expect(await drumOutputStepTone(page, 0, 300)).toBeGreaterThan(0.28);
    expect(await drumOutputStepTone(page, 0, 4 * 261.63)).toBeLessThan(0.02);
    await expectKick(page, 0);
  });
});
