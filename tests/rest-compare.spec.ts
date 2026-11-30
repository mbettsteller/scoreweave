import { expect, test } from '@playwright/test';
import { gotoPitchLesson } from './navigation';
import { expectPianoPitch, expectSilentOutput, observeOutput, outputPitch } from './web-audio';

declare global {
  interface Window {
    restSwapAttacks: number[];
  }
}

test('compares the reference prediction after both piano attacks and both rests', async ({ page }) => {
  await observeOutput(page);
  await page.addInitScript(() => {
    window.restSwapAttacks = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset?: number, duration?: number) {
      window.restSwapAttacks.push(when);
      return start.call(this, when, offset, duration);
    };
  });
  await gotoPitchLesson(page);
  await page.getByRole('button', { name: 'Open rhythm lesson' }).press('Enter');
  const lesson = page.getByRole('region', { name: 'Quarter notes and quarter rests' });
  await lesson.getByRole('button', { name: 'Beat 2, quarter rest', exact: true }).press('Space');
  await lesson.getByRole('button', { name: 'Beat 3, quarter note', exact: true }).press('Space');

  const prediction = lesson.getByRole('group', { name: 'Which beats will sound?' });
  await expect(lesson.locator('#rhythm-pattern')).toHaveText('note("c4 c4 ~ ~").s("piano").gain(1)');
  await prediction.getByRole('checkbox', { name: 'Beat 1' }).press('Space');
  await prediction.getByRole('checkbox', { name: 'Beat 3' }).press('Space');
  await lesson.getByRole('button', { name: 'Listen and compare' }).press('Enter');

  await expect(prediction.getByRole('checkbox', { name: 'Beat 1' })).toBeDisabled();
  const active = lesson.locator('#rhythm-staff [data-active]');
  const feedback = lesson.getByText('You chose 1 and 3. You heard 1 and 2.');
  for (const beat of [1, 2, 3, 4]) {
    await expect(active).toHaveAttribute('data-beat', String(beat));
    const started = Date.now();
    if (beat <= 2) await expectPianoPitch(page, 261.63);
    else await expect.poll(() => outputPitch(page), { intervals: [16, 32], timeout: 750 }).toBe(0);
    await expect(active).toHaveAttribute('data-beat', String(beat));
    await expect(feedback).toHaveCount(0);
    if (beat === 4) {
      await expect(feedback).toBeVisible();
      expect(Date.now() - started).toBeGreaterThan(700);
    }
  }
  const attacks = await page.evaluate(() => window.restSwapAttacks);
  expect(attacks).toHaveLength(2);
  expect(attacks[1] - attacks[0]).toBeCloseTo(1, 2);
  await expect(prediction.getByRole('checkbox', { name: 'Beat 1' })).toBeChecked();
  await expect(prediction.getByRole('checkbox', { name: 'Beat 3' })).toBeChecked();
});

test('stops an empty prediction, replays from beat one, and restores the original measure', async ({ page }) => {
  await observeOutput(page);
  await gotoPitchLesson(page);
  await page.getByRole('button', { name: 'Open rhythm lesson' }).press('Enter');
  const lesson = page.getByRole('region', { name: 'Quarter notes and quarter rests' });
  await lesson.getByRole('button', { name: 'Beat 3, quarter note', exact: true }).press('Space');
  await lesson.getByRole('button', { name: 'Beat 4, quarter rest', exact: true }).press('Space');

  const prediction = lesson.getByRole('group', { name: 'Which beats will sound?' });
  const active = lesson.locator('#rhythm-staff [data-active]');
  const feedback = lesson.getByText('You chose no beats. You heard 1 and 4.');
  await lesson.getByRole('button', { name: 'Listen and compare' }).press('Enter');
  await expect(active).toHaveAttribute('data-beat', '1');
  await expectPianoPitch(page, 261.63);
  const replay = lesson.getByRole('button', { name: 'Replay changed measure' });
  await expect(replay).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(lesson.getByRole('button', { name: 'Stop', exact: true })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(active).toHaveCount(0);
  // The cancelled measure would have sounded its last note and ended within this interval.
  await expectSilentOutput(page, 4050);
  await expect(feedback).toHaveCount(0);

  await replay.press('Space');
  await expect(active).toHaveAttribute('data-beat', '1');
  await expectPianoPitch(page, 261.63);
  await expect(feedback).toBeVisible({ timeout: 5500 });

  await lesson.getByRole('button', { name: 'Beat 2, quarter rest', exact: true }).press('Space');
  await lesson.getByRole('button', { name: 'Start a fresh attempt' }).press('Space');
  await expect(lesson.getByRole('img')).toHaveAccessibleName('4/4 measure: quarter note, quarter rest, quarter note, quarter rest.');
  await expect(lesson.getByRole('button', { name: 'Beat 2, quarter rest', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(lesson.getByRole('button', { name: 'Play measure' })).toBeFocused();
  await expect(prediction).toBeHidden();
  await expect(feedback).toHaveCount(0);
  await expect(active).toHaveCount(0);
});
