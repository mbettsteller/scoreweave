import { expect, test } from '@playwright/test';
import { gotoPitchLesson } from './navigation';

test.describe('rhythm practice with an unsupported browser language', () => {
  test.use({ locale: 'fr-FR' });

  test('identifies both symbols, keeps each first result and repeats by keyboard', async ({ page }) => {
    await gotoPitchLesson(page);
    const open = page.getByRole('button', { name: 'Open rhythm lesson' });
    await open.press('Enter');
    const lesson = page.getByRole('region', { name: 'Quarter notes and quarter rests' });
    const play = lesson.getByRole('button', { name: 'Play measure' });
    await play.press('Space');
    await expect(lesson.getByRole('button', { name: 'Beat 1, quarter note', exact: true }))
      .toHaveAttribute('data-active', '');
    await lesson.getByRole('button', { name: 'Practice rhythm symbols' }).press('Space');

    const practice = lesson.getByRole('region', { name: 'Identify the symbol' });
    const symbol = practice.getByRole('img');
    const note = practice.getByRole('button', { name: 'Quarter note' });
    const rest = practice.getByRole('button', { name: 'Quarter rest' });
    const feedback = practice.getByRole('status');
    await expect(lesson.locator('[data-active]')).toHaveCount(0);
    await expect(play).toBeHidden();
    await expect(symbol).toBeFocused();
    await expect(symbol).toHaveAccessibleName('Filled oval with a straight stem.');
    await expect(symbol.locator('.vf-stavenote')).toHaveCount(1);
    await expect(symbol.locator('.vf-stavenote')).toContainText('\uE0A4');

    await page.keyboard.press('Tab');
    await expect(note).toBeFocused();
    await expect(note).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Tab');
    await expect(rest).toBeFocused();
    await page.keyboard.press('Space');
    await expect(feedback).toHaveText('Incorrect. This is a quarter note.');
    await note.press('Space');
    await expect(feedback).toHaveText('Incorrect. This is a quarter note.');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(practice.getByRole('button', { name: 'Next symbol' })).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(symbol).toBeFocused();
    await expect(symbol).toHaveAccessibleName('Zigzag shape with a curved hook.');
    await expect(symbol.locator('.vf-stavenote')).toHaveCount(1);
    await expect(symbol.locator('.vf-stavenote')).toContainText('\uE4E5');
    await expect(feedback).toBeEmpty();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(feedback).toHaveText('Correct. This is a quarter rest.');
    const repeat = practice.getByRole('button', { name: 'Repeat practice' });
    await page.keyboard.press('Tab');
    await expect(repeat).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(symbol).toBeFocused();
    await expect(symbol).toHaveAccessibleName('Filled oval with a straight stem.');
    await expect(feedback).toBeEmpty();

    await practice.getByRole('button', { name: 'Back to measure' }).press('Enter');
    await expect(lesson.getByRole('button', { name: 'Practice rhythm symbols' })).toBeFocused();
    await lesson.getByRole('button', { name: 'Back to pitch lesson' }).press('Enter');
    await expect(open).toBeFocused();
  });
});

test.describe('German rhythm practice', () => {
  test.use({ locale: 'de-AT' });

  test('localizes the choices, descriptions and feedback', async ({ page }) => {
    await gotoPitchLesson(page);
    await page.getByRole('button', { name: 'Rhythmuslektion öffnen' }).click();
    await page.getByRole('button', { name: 'Rhythmuszeichen üben' }).click();
    const practice = page.getByRole('region', { name: 'Bestimme das Zeichen' });
    await expect(practice.getByRole('img')).toHaveAccessibleName('Ausgefüllte ovale Form mit geradem Stiel.');
    await practice.getByRole('button', { name: 'Viertelnote' }).click();
    await expect(practice.getByRole('status')).toHaveText('Richtig. Das ist eine Viertelnote.');
    await practice.getByRole('button', { name: 'Nächstes Zeichen' }).click();
    await expect(practice.getByRole('img')).toHaveAccessibleName('Zickzackform mit gebogenem Haken.');
    await practice.getByRole('button', { name: 'Viertelpause' }).click();
    await expect(practice.getByRole('status')).toHaveText('Richtig. Das ist eine Viertelpause.');
    await expect(practice.getByRole('button', { name: 'Übung wiederholen' })).toBeVisible();
  });
});
