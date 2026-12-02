import { expect, test } from '@playwright/test';
import { gotoPitchLesson } from './navigation';
import { expectPianoPitch, expectSilentOutput, observeOutput, outputPitch } from './web-audio';

test('hears the raised second note on beat 3 and reveals the comparison after all four beats', async ({ page }) => {
  await observeOutput(page);
  await gotoPitchLesson(page);
  await page.getByRole('button', { name: 'Open rhythm lesson' }).press('Enter');
  const change = page.getByRole('region', { name: 'Pitch change' });
  const prediction = change.getByRole('group', { name: 'How does the second note compare to the first?' });
  await expect(prediction).toBeHidden();
  const second = change.getByRole('button', { name: /^Beat 3, / });
  await second.press('Space');
  for (let step = 0; step < 4; step++) await second.press('ArrowUp');
  await expect(second).toHaveAccessibleName('Beat 3, G4');
  await prediction.getByRole('button', { name: 'Higher' }).press('Space');

  const active = change.locator('#pitch-change-staff [data-active]');
  const feedback = change.getByText('You chose higher. You heard higher.');
  let lastBeatStarted = 0;
  for (const [index, frequency] of [261.63, 0, 392, 0].entries()) {
    await expect(active).toHaveAttribute('data-beat', String(index + 1));
    if (index === 3) lastBeatStarted = Date.now();
    expect(await active.evaluate(element => getComputedStyle(element, '::after').height))
      .toBe(frequency ? '16px' : '3px');
    if (frequency) await expectPianoPitch(page, frequency);
    else await expect.poll(() => outputPitch(page), { intervals: [16, 32], timeout: 750 }).toBe(0);
    await expect(active).toHaveAttribute('data-beat', String(index + 1));
    await expect(feedback).toBeHidden();
  }
  await expect(feedback).toBeVisible();
  expect(Date.now() - lastBeatStarted).toBeGreaterThan(700);
  await expect(active).toHaveCount(0);
});

test('stops a prediction, replays from beat 1, and lets the learner compare both measures', async ({ page }) => {
  await observeOutput(page);
  await gotoPitchLesson(page);
  await page.getByRole('button', { name: 'Open rhythm lesson' }).press('Enter');
  const change = page.getByRole('region', { name: 'Pitch change' });
  const first = change.getByRole('button', { name: /^Beat 1, / });
  const active = change.locator('#pitch-change-staff [data-active]');
  const stop = change.getByRole('button', { name: 'Stop', exact: true });
  const replay = change.getByRole('button', { name: 'Replay changed measure' });
  const original = change.getByRole('button', { name: 'Hear the original' });
  const changed = change.getByRole('button', { name: 'Hear my change' });
  const feedback = change.getByText('You chose higher. You heard lower.');

  await first.press('Enter');
  await first.press('ArrowUp');
  await change.getByRole('button', { name: 'Higher' }).press('Enter');
  await expect(active).toHaveAttribute('data-beat', '1');
  await expectPianoPitch(page, 293.66);
  await expect(stop).toBeFocused();
  await page.keyboard.press('Space');
  await expect(active).toHaveCount(0);
  await expect(replay).toBeFocused();
  // Even the remaining scheduled attack must be silent.
  await expectSilentOutput(page, 4050);
  await expect(feedback).toBeHidden();
  await expect(original).toBeHidden();
  await expect(changed).toBeHidden();

  await page.keyboard.press('Space');
  await expect(active).toHaveAttribute('data-beat', '1');
  await expectPianoPitch(page, 293.66);
  await expect(feedback).toBeVisible();
  await expect(changed).toBeFocused();

  await original.press('Space');
  await expect(active).toHaveAttribute('data-beat', '1');
  await expectPianoPitch(page, 261.63);
  await expect(active).toHaveAttribute('data-beat', '3');
  await expectPianoPitch(page, 261.63);
  await expect(original).toBeFocused();

  await changed.press('Space');
  await expect(active).toHaveAttribute('data-beat', '1');
  await expectPianoPitch(page, 293.66);
  await expect(active).toHaveAttribute('data-beat', '3');
  await expectPianoPitch(page, 261.63);
  await expect(changed).toBeFocused();
  await expect(feedback).toBeVisible();

  await change.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(first).toHaveAccessibleName('Beat 1, C4');
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await expect(change.getByRole('button', { name: 'Beat 3, C4' })).toBeEnabled();
  await expect(change.getByRole('button', { name: 'Higher' })).toBeHidden();
  await expect(feedback).toBeHidden();
});

test.describe('German pitch prediction with touch input', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 360, height: 700 } });

  test('accepts equal pitch on an unmoved note and shows the German comparison', async ({ page }) => {
    await gotoPitchLesson(page);
    await page.getByRole('button', { name: 'Rhythmuslektion öffnen' }).tap();
    const change = page.getByRole('region', { name: 'Tonhöhe ändern' });
    await change.getByRole('button', { name: 'Schlag 3, C4' }).tap();
    const prompt = change.getByRole('group', { name: 'Wie klingt die zweite Note im Vergleich zur ersten?' });
    await prompt.getByRole('button', { name: 'Gleich hoch' }).tap();
    await expect(change.getByRole('button', { name: 'Stopp', exact: true })).toBeVisible();
    await expect(change.getByText('Du hast gleich hoch gewählt. Du hast gleich hoch gehört.')).toBeVisible();
    await expect(change.getByRole('button', { name: 'Original anhören' })).toBeVisible();
    await expect(change.getByRole('button', { name: 'Meine Änderung anhören' })).toBeVisible();
    await change.getByRole('button', { name: 'Erneut versuchen' }).tap();
    await expect(prompt).toBeHidden();
  });
});

test('starting either measure ends playback in the other exercise', async ({ page }) => {
  await gotoPitchLesson(page);
  await page.getByRole('button', { name: 'Open rhythm lesson' }).press('Enter');
  const change = page.getByRole('region', { name: 'Pitch change' });
  const restActive = page.locator('#rhythm-staff [data-active]');
  const pitchActive = change.locator('#pitch-change-staff [data-active]');
  const restPlay = page.getByRole('button', { name: 'Play measure', exact: true });
  const replay = change.getByRole('button', { name: 'Replay changed measure' });

  await change.getByRole('button', { name: 'Beat 3, C4' }).press('Space');
  await restPlay.press('Space');
  await expect(restActive).toHaveAttribute('data-beat', '1');
  await change.getByRole('button', { name: 'Same', exact: true }).press('Space');
  await expect(pitchActive).toHaveAttribute('data-beat', '1');
  await expect(restActive).toHaveCount(0);

  await restPlay.press('Space');
  await expect(restActive).toHaveAttribute('data-beat', '1');
  await expect(pitchActive).toHaveCount(0);
  await expect(replay).toBeVisible();
  await expect(change.getByText('You chose the same. You heard the same.')).toBeHidden();
});

test('shows the original score during its playback and restores the change after playback', async ({ page }) => {
  await gotoPitchLesson(page);
  await page.getByRole('button', { name: 'Open rhythm lesson' }).press('Enter');
  const change = page.getByRole('region', { name: 'Pitch change' });
  const first = change.getByRole('button', { name: /^Beat 1, / });
  const original = change.getByRole('button', { name: 'Hear the original' });
  const stop = change.getByRole('button', { name: 'Stop', exact: true });
  const symbol = change.locator('.vf-stavenote').first();
  const noteHeight = () => symbol.evaluate(note =>
    note.getBoundingClientRect().top - note.closest('svg')!.getBoundingClientRect().top,
  );

  const originalHeight = await noteHeight();
  await first.press('Space');
  await first.press('ArrowUp');
  const changedHeight = await noteHeight();
  expect(changedHeight).toBeLessThan(originalHeight);
  await change.getByRole('button', { name: 'Lower' }).press('Space');
  await expect(original).toBeVisible();

  await original.press('Space');
  await expect(stop).toBeVisible();
  await expect(first).toHaveAccessibleName('Beat 1, C4', { timeout: 1000 });
  expect(await noteHeight()).toBeCloseTo(originalHeight);
  await expect(original).toBeFocused();
  await expect(first).toHaveAccessibleName('Beat 1, D4');
  expect(await noteHeight()).toBeCloseTo(changedHeight);

  await original.press('Space');
  await expect(first).toHaveAccessibleName('Beat 1, C4');
  await stop.press('Space');
  await expect(first).toHaveAccessibleName('Beat 1, D4');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  expect(await noteHeight()).toBeCloseTo(changedHeight);
});
