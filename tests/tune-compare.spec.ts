import { expect, test } from '@playwright/test';
import { drumOutputSteps, drumOutputStepTone, expectSilentOutput, observeOutput } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

test('compares a series of pitch moves as one edit and plays each version once', async ({ page }) => {
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  const tune = page.getByRole('region', { name: 'Write a tune' });
  const before = tune.getByRole('button', { name: 'Before', exact: true });
  const after = tune.getByRole('button', { name: 'After', exact: true });
  const note = tune.getByRole('button', { name: /^Measure 1, beat 1,/ });
  await expect(before).toBeHidden();
  await expect(after).toBeHidden();

  await note.press('Space');
  await note.press('ArrowUp');
  await note.press('ArrowUp');
  await expect(note).toHaveAccessibleName('Measure 1, beat 1, E4');

  for (const version of [
    { button: before, name: 'C4', frequency: 261.63, otherFrequency: 329.63 },
    { button: after, name: 'E4', frequency: 329.63, otherFrequency: 261.63 },
  ]) {
    await version.button.press('Enter');
    await expect(tune.getByRole('img', { name: `Changed beat: Measure 1, beat 1, ${version.name}` })).toBeVisible();
    const pitch = await drumOutputStepTone(page, 0, version.frequency);
    const otherPitch = await drumOutputStepTone(page, 0, version.otherFrequency);
    expect(pitch).toBeGreaterThan(otherPitch * 1.2);
    const ending = await drumOutputSteps(page, 28, 5);
    expect(ending[0].rms).toBeGreaterThan(0.01);
    expect(ending[4].rms).toBeLessThan(0.001);
    await expect(version.button).toHaveAttribute('aria-pressed', 'false');
    await expect(tune.getByRole('img', { name: 'Changed beat: Measure 1, beat 1, E4' })).toBeVisible();
  }
  await expectSilentOutput(page);
  await expect(note).toHaveAttribute('aria-pressed', 'true');
  await tune.getByRole('button', { name: 'Play', exact: true }).press('Enter');
  expect(await drumOutputStepTone(page, 32, 329.63)).toBeGreaterThan(0.01);
});

test('choosing a different beat ends the current pitch edit', async ({ page }) => {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  const tune = page.getByRole('region', { name: 'Write a tune' });
  const first = tune.getByRole('button', { name: /^Measure 1, beat 1,/ });
  await first.press('Space');
  await first.press('ArrowUp');
  await tune.getByRole('button', { name: 'Measure 1, beat 2, C4' }).press('Space');
  await first.press('Space');
  await first.press('ArrowUp');

  await tune.getByRole('button', { name: 'Before', exact: true }).press('Enter');
  await expect(first).toHaveAccessibleName('Measure 1, beat 1, D4');
  await tune.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
  await expect(first).toHaveAccessibleName('Measure 1, beat 1, E4');
  await expect(first).toBeEnabled();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
});

test.describe('German Tune with touch', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('compares a note switched to a rest at the same beat', async ({ page }) => {
    await observeOutput(page, true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Schreibe eine Melodie' }).tap();
    const tune = page.getByRole('region', { name: 'Schreibe eine Melodie' });
    const toggle = tune.getByRole('switch', { name: /^Takt 1, Schlag 2,/ });
    const before = tune.getByRole('button', { name: 'Vorher', exact: true });
    const after = tune.getByRole('button', { name: 'Nachher', exact: true });

    await toggle.tap();
    await before.tap();
    await expect(before).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle).toHaveAccessibleName('Takt 1, Schlag 2, C4');
    await expect(tune.getByRole('img', { name: 'Geänderter Schlag: Takt 1, Schlag 2, C4' })).toBeVisible();
    expect(await drumOutputStepTone(page, 4, 261.63)).toBeGreaterThan(0.01);

    await after.tap();
    await expect(after).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle).toHaveAccessibleName('Takt 1, Schlag 2, Pause');
    const mark = tune.getByRole('img', { name: 'Geänderter Schlag: Takt 1, Schlag 2, Pause' });
    await expect(mark).toBeVisible();
    await expect(mark).toHaveCSS('animation-name', 'none');
    const marks = [await mark.boundingBox(), await toggle.boundingBox()];
    const [markCenter, toggleCenter] = marks.map(box => box!.x + box!.width / 2);
    expect(markCenter).toBeCloseTo(toggleCenter);
    const beats = await drumOutputSteps(page, 0, 9);
    expect(beats[0].rms).toBeGreaterThan(0.01);
    expect(beats[4].rms).toBeLessThan(0.001);
    expect(beats[8].rms).toBeGreaterThan(0.01);
  });
});
