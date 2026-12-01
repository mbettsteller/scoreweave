import { expect, test } from '@playwright/test';
import { installVoiceMicrophone } from './voice-microphone';
import { drumOutputSteps, drumOutputStepTone, expectSilentOutput, observeOutput } from './web-audio';

test.describe('Backstage rests on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('a touch edit shows a Quarter Rest on the Backstage staff', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Play with marimba' }).tap();
    const staff = page.getByRole('group', { name: 'Your melody', exact: true });
    const third = staff.getByRole('button', { name: /Measure 1, beat 3, / });
    await third.tap();
    const written = staff.locator('svg [data-note="3"]:not([data-active])');
    await expect(third).toHaveAccessibleName('Measure 1, beat 3, G4');
    await staff.getByRole('button', { name: 'Make a rest' }).tap();

    await expect(third).toHaveAccessibleName('Measure 1, beat 3, quarter rest');
    await expect(third).toHaveAttribute('aria-pressed', 'true');
    // SMuFL quarter-rest glyph rendered on the staff.
    await expect(written.locator('text')).toHaveText('\uE4E5');
    await expect(written).not.toHaveAttribute('data-pitch', /.+/);
    await expect(staff.getByRole('button', { name: 'Restore note' })).toBeVisible();
    await expect(staff.getByRole('button', { name: 'Higher' })).toBeDisabled();
  });
});

test.describe('German Backstage rest controls', () => {
  test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

  test('a keyboard edit leaves the Drum Loop playing and restores the edited marimba pitch', async ({ page }) => {
    await observeOutput(page, true);
    await page.goto('/');
    await page.getByRole('button', { name: 'Mit Marimba spielen' }).press('Enter');
    const fifth = page.getByRole('button', { name: /Takt 2, Schlag 1, / });
    await fifth.press('ArrowUp');
    await expect(fifth).toHaveAccessibleName('Takt 2, Schlag 1, A4');
    for (const name of ['Takt 2, Schlag 2, F4', 'Takt 2, Schlag 3, D4', 'Takt 2, Schlag 4, C4',
      'Tiefer', 'Höher', 'Pause setzen']) {
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name, exact: true })).toBeFocused();
    }
    await page.keyboard.press('Space');
    await expect(fifth).toHaveAccessibleName('Takt 2, Schlag 1, Viertelpause');
    await expect(page.getByRole('button', { name: 'Note wiederherstellen' })).toBeFocused();

    expect(await drumOutputStepTone(page, 16, 70)).toBeGreaterThan(0.02);
    expect(await drumOutputStepTone(page, 16, 392)).toBeLessThan(0.02);
    expect(await drumOutputStepTone(page, 16, 440)).toBeLessThan(0.02);
    const unchanged = [[20, 349.23], [24, 293.66], [28, 261.63], [32, 261.63], [36, 329.63], [40, 392], [44, 440]];
    for (const [step, pitch] of unchanged) {
      expect(await drumOutputStepTone(page, step, pitch)).toBeGreaterThan(0.12);
    }

    await page.keyboard.press('Space');
    await expect(fifth).toHaveAccessibleName('Takt 2, Schlag 1, A4');
    expect(await drumOutputStepTone(page, 48, 4 * 440)).toBeGreaterThan(0.06);
    expect(await drumOutputStepTone(page, 48, 70)).toBeGreaterThan(0.02);

    await page.getByRole('button', { name: 'Stopp', exact: true }).press('Enter');
    await expectSilentOutput(page, 650);
    await page.getByRole('button', { name: 'Erneut abspielen' }).press('Enter');
    await expect(page.getByRole('button', { name: 'Stopp', exact: true })).toBeVisible();
    expect(await drumOutputStepTone(page, 16, 4 * 440)).toBeGreaterThan(0.06);
    expect(await drumOutputStepTone(page, 16, 70)).toBeGreaterThan(0.02);
  });
});

test('a live Quarter Rest lets the outgoing Big hall tail fade into silence', async ({ page }) => {
  await installVoiceMicrophone(page, { frequency: 880, toneDuration: 0.14 });
  await observeOutput(page, true);
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });

  await button('Record my voice').press('Enter');
  await button('Big hall').press('Space');
  await button('Stop').press('Enter');
  await page.getByRole('radio', { name: 'No drums' }).press('Space');
  await expectSilentOutput(page, 300);
  await button('Play again').press('Enter');
  await expect(button('Stop')).toBeVisible();
  // Measure 2 starts at sixteenth 16. The four-millisecond window just
  // before it gives a reference level for the uninterrupted Hall tail.
  const [uninterrupted] = await drumOutputSteps(page, 16, 1, 4);
  expect(uninterrupted.rms).toBeGreaterThan(0.008);

  await button('Stop').press('Enter');
  await expectSilentOutput(page, 300);
  await button('Play again').press('Enter');
  await expect(button('Stop')).toBeVisible();
  expect(await drumOutputStepTone(page, 0.25, 880)).toBeGreaterThan(0.10);
  await button('Measure 2, beat 1, G4').press('Enter');
  await button('Make a rest').press('Space');

  const [releasing] = await drumOutputSteps(page, 16, 1, 4);
  const [rest] = await drumOutputSteps(page, 16.15, 1);
  expect(releasing.rms).toBeLessThan(uninterrupted.rms * 0.35);
  expect(rest.rms).toBeLessThan(0.001);
});

test('Echo stays on the Voice Sound and falls silent for the Quarter Rest', async ({ page }) => {
  await installVoiceMicrophone(page, { frequency: 880, toneDuration: 0.14 });
  await observeOutput(page, true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Record my voice' }).press('Enter');
  const echo = page.getByRole('button', { name: 'Echo', exact: true });
  await echo.press('Space');
  await page.getByRole('button', { name: 'Measure 1, beat 3, G4' }).press('Enter');
  await page.getByRole('button', { name: 'Make a rest' }).press('Space');

  await expect(echo).toHaveAttribute('aria-pressed', 'true');
  // The E4 reflection at 0.2 s fits in its Beat. The reflection at 0.6 s
  // would spill into the following Quarter Rest.
  expect(await drumOutputStepTone(page, 37.75, 1108.73)).toBeGreaterThan(0.06);
  expect(await drumOutputStepTone(page, 40, 70)).toBeGreaterThan(0.02);
  expect(await drumOutputStepTone(page, 40.25, 1318.51)).toBeLessThan(0.015);
  expect(await drumOutputStepTone(page, 40.75, 1108.73)).toBeLessThan(0.015);
});
