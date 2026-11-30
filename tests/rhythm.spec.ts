import { expect, test } from '@playwright/test';
import { gotoPitchLesson } from './navigation';

test('opens an engraved four-beat rhythm lesson and returns by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await gotoPitchLesson(page);
  const open = page.getByRole('button', { name: 'Open rhythm lesson' });
  await open.focus();
  await page.keyboard.press('Enter');
  const lesson = page.getByRole('region', { name: 'Quarter notes and quarter rests' });
  await expect(lesson).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quarter notes and quarter rests');
  await expect(lesson.getByText('Each quarter note and each quarter rest lasts one beat.', { exact: false })).toBeVisible();
  const score = lesson.getByRole('img');
  await expect(score).toHaveAccessibleName('4/4 measure: quarter note, quarter rest, quarter note, quarter rest.');
  await expect(score).toBeInViewport({ ratio: 1 });
  const symbols = score.locator('.vf-stavenote');
  await expect(symbols).toHaveCount(4);
  for (const [index, glyph] of ['\uE0A4', '\uE4E5', '\uE0A4', '\uE4E5'].entries()) {
    await expect(symbols.nth(index)).toContainText(glyph);
  }
  await expect(score.locator('.vf-timesignature')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(lesson.getByRole('button', { name: 'Play measure' })).toBeFocused();
  await expect(lesson.getByRole('button', { name: 'Play measure' })).toHaveCSS('outline-style', 'solid');
  for (const name of [
    'Stop',
    'Beat 1, quarter note',
    'Beat 2, quarter rest',
    'Beat 3, quarter note',
    'Beat 4, quarter rest',
    'Practice rhythm symbols',
    'Beat 1, C4',
    'Beat 3, C4',
    'Back to pitch lesson',
  ]) {
    await page.keyboard.press('Tab');
    await expect(lesson.getByRole('button', { name, exact: true })).toBeFocused();
  }
  await page.locator('#open-rhythm').evaluate(button => {
    const rhythm = document.querySelector<HTMLElement>('#rhythm-lesson')!;
    button.addEventListener('focus', () => {
      button.dataset.rhythmVisibleAtFocus = String(!rhythm.hidden);
    }, { once: true });
  });
  await page.keyboard.press('Enter');
  await expect(open).toHaveAttribute('data-rhythm-visible-at-focus', 'true');
  await expect(lesson).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('C-major phrase');
  await expect(open).toBeFocused();
});
