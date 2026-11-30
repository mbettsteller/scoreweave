import { expect, test } from '@playwright/test';
import { drumOutputSteps, drumOutputStepTone, expectPianoPitch, expectSilentOutput, observeOutput } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

test('opens a fresh piano Tune and returns to a stopped demonstration', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  const demo = page.getByRole('region', { name: 'Instrument demo' });
  await demo.getByRole('button', { name: 'Play', exact: true }).press('Enter');
  await expect(demo.locator('[data-active]')).toBeVisible();

  await demo.getByRole('button', { name: 'Write a tune' }).press('Enter');
  const tune = page.getByRole('region', { name: 'Write a tune' });
  await expect(tune.getByRole('heading', { name: 'Write a tune' })).toBeFocused();
  await expect(demo).toBeHidden();
  await expect(demo.locator('[data-active]')).toHaveCount(0);
  await expect(tune.getByRole('button', { name: /^Measure [12], beat [1-4], C4$/ })).toHaveCount(8);
  await expectPianoPitch(page, 261.63);

  const firstBeat = tune.locator('[data-beat="1"][data-active]');
  await expect(firstBeat).toBeVisible();
  await tune.getByRole('switch', { name: 'Measure 1, beat 1, C4' }).press('Space');
  expect(await firstBeat.count()).toBe(0);
  await expect(tune.getByRole('switch', { name: 'Measure 1, beat 1, rest' })).not.toBeChecked();
  await tune.getByRole('button', { name: 'Back to instrument demo' }).press('Enter');
  await expect(tune).toBeHidden();
  await expect(demo.getByRole('heading', { name: 'Instrument demo' })).toBeFocused();
  await expectSilentOutput(page);

  await demo.getByRole('button', { name: 'Write a tune' }).press('Enter');
  await expect(tune.getByRole('switch', { name: 'Measure 1, beat 1, C4' })).toBeChecked();
  await expectPianoPitch(page, 261.63);
  await tune.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
  await expect(tune.locator('[data-active]')).toHaveCount(0);
  await expectSilentOutput(page);
  await tune.getByRole('button', { name: 'Play', exact: true }).press('Enter');
  await expectPianoPitch(page, 261.63);
});

test('highlights an edited pitch once the matching note is heard', async ({ page }) => {
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  const tune = page.getByRole('region', { name: 'Write a tune' });
  const note = tune.getByRole('button', { name: /^Measure 1, beat 1,/ });
  const firstBeat = tune.locator('[data-beat="1"][data-active]');
  await note.press('Space');
  await expect(firstBeat).toBeVisible();
  await note.press('ArrowUp');
  expect(await firstBeat.count()).toBe(0);
  await expect(note).toHaveAccessibleName('Measure 1, beat 1, D4');

  const initialC = await drumOutputStepTone(page, 0, 261.63);
  const initialD = await drumOutputStepTone(page, 0, 293.66);
  expect(initialC).toBeGreaterThan(initialD * 1.2);
  const editedC = await drumOutputStepTone(page, 32, 261.63);
  const editedD = await drumOutputStepTone(page, 32, 293.66);
  expect(editedD).toBeGreaterThan(editedC * 1.2);
  await expect(firstBeat).toBeVisible();
});

test('edits the next Measure without reattacking or starting the Tune over', async ({ page }) => {
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  const tune = page.getByRole('region', { name: 'Write a tune' });
  await expect(tune.locator('[data-beat="1"][data-active]')).toBeVisible();

  await tune.getByRole('switch', { name: 'Measure 1, beat 2, C4' }).press('Space');
  const nextNote = tune.getByRole('button', { name: /^Measure 2, beat 1,/ });
  await nextNote.press('Space');
  await nextNote.press('ArrowUp');
  await expect(nextNote).toHaveAccessibleName('Measure 2, beat 1, D4');

  // The observer is anchored at the first attack and measures sixteenth-note slots at 112 BPM.
  const steps = await drumOutputSteps(page, 0, 17);
  for (const [step, output] of steps.entries()) {
    if (step % 4 === 0) {
      expect(output.attack, `attack at step ${step}`).toBeGreaterThan(0.001);
    } else {
      expect(output.attack, `no extra attack at step ${step}`).toBeLessThan(steps[step - step % 4].attack);
    }
  }
  const measureTwoC = await drumOutputStepTone(page, 16, 261.63);
  const measureTwoD = await drumOutputStepTone(page, 16, 293.66);
  expect(measureTwoD).toBeGreaterThan(measureTwoC * 1.2);

  const nextPass = await drumOutputSteps(page, 32, 5);
  expect(nextPass[0].rms).toBeGreaterThan(0.01);
  expect(nextPass[4].rms).toBeLessThan(0.001);

  const toggle = tune.getByRole('switch', { name: /^Measure 2, beat 1,/ });
  await toggle.press('Space');
  await expect(toggle).toHaveAccessibleName('Measure 2, beat 1, rest');
  await expect(nextNote).toHaveCount(0);
  await expect(tune.getByRole('button', { name: 'Move note up' })).toBeDisabled();
  await toggle.press('Space');
  await expect(nextNote).toHaveAccessibleName('Measure 2, beat 1, D4');
  const restoredC = await drumOutputStepTone(page, 48, 261.63);
  const restoredD = await drumOutputStepTone(page, 48, 293.66);
  expect(restoredD).toBeGreaterThan(restoredC * 1.2);
});

test.describe('German Tune with touch and reduced motion', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('chooses and switches notes in the second Measure', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Schreibe eine Melodie' }).tap();
    const tune = page.getByRole('region', { name: 'Schreibe eine Melodie' });
    await expect(tune).toHaveAttribute('lang', 'de');
    const note = tune.getByRole('button', { name: /^Takt 2, Schlag 4,/ });
    const toggle = tune.getByRole('switch', { name: /^Takt 2, Schlag 4,/ });
    const up = tune.getByRole('button', { name: 'Note nach oben bewegen' });
    const down = tune.getByRole('button', { name: 'Note nach unten bewegen' });
    await expect(tune.locator('[data-active]')).toHaveCSS('animation-name', 'none');

    await note.tap();
    await expect(down).toBeDisabled();
    for (const pitch of ['D4', 'E4', 'F4', 'G4', 'A4', 'H4', 'C5']) {
      await up.tap();
      await expect(note).toHaveAccessibleName(`Takt 2, Schlag 4, ${pitch}`);
    }
    await expect(up).toBeDisabled();
    await down.tap();
    await expect(note).toHaveAccessibleName('Takt 2, Schlag 4, H4');

    await toggle.tap();
    await expect(toggle).toHaveAccessibleName('Takt 2, Schlag 4, Pause');
    await expect(note).toHaveCount(0);
    await expect(up).toBeDisabled();
    await expect(down).toBeDisabled();

    await toggle.tap();
    await expect(note).toHaveAccessibleName('Takt 2, Schlag 4, H4');
    await expect(note).toHaveAttribute('aria-pressed', 'false');
  });
});
