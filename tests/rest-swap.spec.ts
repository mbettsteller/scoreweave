import { expect, test } from '@playwright/test';
import { gotoPitchLesson } from './navigation';

test('exchanging beats two and three moves the quarter note on the staff', async ({ page }) => {
  await gotoPitchLesson(page);
  await page.getByRole('button', { name: 'Open rhythm lesson' }).click();
  const lesson = page.getByRole('region', { name: 'Quarter notes and quarter rests' });
  const score = lesson.getByRole('img');
  await expect(lesson.getByText('Choose a quarter note and a quarter rest on the staff to swap them.', { exact: false })).toBeVisible();
  await expect(score).toHaveAccessibleName('4/4 measure: quarter note, quarter rest, quarter note, quarter rest.');

  await lesson.getByRole('button', { name: 'Beat 2, quarter rest' }).click();
  const selected = lesson.getByRole('button', { name: 'Beat 2, quarter rest, selected' });
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
  expect(await selected.evaluate(element => getComputedStyle(element, '::before').borderTopColor)).toBe('rgb(244, 196, 48)');
  await lesson.getByRole('button', { name: 'Beat 3, quarter note' }).press('Enter');

  await expect(score).toHaveAccessibleName('4/4 measure: quarter note, quarter note, quarter rest, quarter rest.');
  const symbols = score.locator('.vf-stavenote');
  await expect(symbols).toHaveCount(4);
  for (const [index, glyph] of ['\uE0A4', '\uE0A4', '\uE4E5', '\uE4E5'].entries()) {
    await expect(symbols.nth(index)).toContainText(glyph);
  }
  await expect(lesson.getByRole('button', { name: 'Beat 3, quarter rest' })).toBeFocused();
});

test.describe('rest swap with an unsupported browser language', () => {
  test.use({ locale: 'fr-FR' });

  test('uses English controls and accepts a different pair by keyboard', async ({ page }) => {
    await gotoPitchLesson(page);
    await page.getByRole('button', { name: 'Open rhythm lesson' }).press('Enter');
    const lesson = page.getByRole('region', { name: 'Quarter notes and quarter rests' });
    const score = lesson.getByRole('img');

    await expect(lesson).toHaveAttribute('lang', 'en');
    await expect(lesson.getByText('Choose a quarter note and a quarter rest on the staff to swap them.', { exact: false })).toBeVisible();
    await lesson.getByRole('button', { name: 'Stop', exact: true }).focus();
    await page.keyboard.press('Tab');
    await expect(lesson.getByRole('button', { name: 'Beat 1, quarter note' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(lesson.getByRole('button', { name: 'Beat 1, quarter note, selected' })).toBeFocused();

    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(lesson.getByRole('button', { name: 'Beat 3, quarter note' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(score).toHaveAccessibleName('4/4 measure: quarter note, quarter rest, quarter note, quarter rest.');
    await expect(lesson.getByRole('button', { name: 'Beat 3, quarter note, selected' })).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(lesson.getByRole('button', { name: 'Beat 4, quarter rest' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(score).toHaveAccessibleName('4/4 measure: quarter note, quarter rest, quarter rest, quarter note.');
    await expect(lesson.getByRole('button', { name: 'Beat 4, quarter note' })).toBeFocused();
    for (const beat of [1, 2, 3, 4]) {
      await page.keyboard.press('Tab');
      await expect(lesson.getByRole('checkbox', { name: `Beat ${beat}` })).toBeFocused();
    }
    for (const name of ['Listen and compare', 'Stop', 'Start a fresh attempt']) {
      await page.keyboard.press('Tab');
      await expect(lesson.getByRole('button', { name, exact: true })).toBeFocused();
    }
    await page.keyboard.press('Tab');
    await expect(lesson.getByRole('button', { name: 'Practice rhythm symbols' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(lesson.getByRole('region', { name: 'Identify the symbol' })).toBeVisible();
    await lesson.getByRole('button', { name: 'Back to measure' }).press('Enter');
    await expect(score).toHaveAccessibleName('4/4 measure: quarter note, quarter rest, quarter rest, quarter note.');
    await lesson.getByRole('button', { name: 'Back to pitch lesson' }).press('Enter');
    await expect(page.getByRole('button', { name: 'Practice note naming' })).toBeVisible();
    await page.getByRole('button', { name: 'Open rhythm lesson' }).press('Enter');
    await expect(score).toHaveAccessibleName('4/4 measure: quarter note, quarter rest, quarter note, quarter rest.');
  });
});

test.describe('German rest swap with touch input', () => {
  test.use({ locale: 'de-AT', hasTouch: true, viewport: { width: 320, height: 700 } });

  test('exchanges symbols and compares predictions by touch in German', async ({ page }) => {
    await gotoPitchLesson(page);
    await page.getByRole('button', { name: 'Rhythmuslektion öffnen' }).tap();
    const lesson = page.getByRole('region', { name: 'Viertelnoten und Viertelpausen' });
    const score = lesson.getByRole('img');

    await expect(lesson).toHaveAttribute('lang', 'de');
    await expect(lesson.getByText('Wähle im Notensystem eine Viertelnote und eine Viertelpause, um sie zu tauschen.', { exact: false })).toBeVisible();
    await expect(score).toBeInViewport({ ratio: 1 });
    await lesson.getByRole('button', { name: 'Schlag 1, Viertelnote' }).tap();
    await expect(lesson.getByRole('button', { name: 'Schlag 1, Viertelnote, ausgewählt' })).toHaveAttribute('aria-pressed', 'true');
    await lesson.getByRole('button', { name: 'Schlag 4, Viertelpause' }).tap();
    await expect(score).toHaveAccessibleName('4/4-Takt: Viertelpause, Viertelpause, Viertelnote, Viertelnote.');
    await expect(lesson.getByRole('button', { name: 'Schlag 1, Viertelpause' })).toHaveAttribute('aria-pressed', 'false');
    await expect(lesson.getByRole('button', { name: 'Schlag 4, Viertelnote' })).toHaveAttribute('aria-pressed', 'false');

    const prediction = lesson.getByRole('group', { name: 'Welche Schläge werden klingen?' });
    await expect(prediction).toBeVisible();
    for (const beat of [1, 2, 3, 4]) {
      await prediction.getByText(`Schlag ${beat}`, { exact: true }).tap();
    }
    await lesson.getByRole('button', { name: 'Anhören und vergleichen' }).tap();
    await expect(lesson.getByText('Du hast 1, 2, 3 und 4 gewählt. Du hast 3 und 4 gehört.')).toBeVisible();
    await expect(lesson.getByRole('button', { name: 'Geänderten Takt erneut abspielen' })).toBeVisible();
    await lesson.getByRole('button', { name: 'Neuen Versuch starten' }).tap();

    await lesson.getByRole('button', { name: 'Schlag 1, Viertelnote' }).tap();
    await lesson.getByRole('button', { name: 'Schlag 4, Viertelpause' }).tap();
    for (const beat of [1, 2, 3, 4]) {
      await expect(prediction.getByRole('checkbox', { name: `Schlag ${beat}` })).not.toBeChecked();
    }
    for (const beat of [3, 4]) {
      await prediction.getByText(`Schlag ${beat}`, { exact: true }).tap();
    }
    await lesson.getByRole('button', { name: 'Anhören und vergleichen' }).tap();
    await expect(lesson.getByText('Du hast 3 und 4 gewählt. Du hast 3 und 4 gehört.')).toBeVisible();
  });
});
