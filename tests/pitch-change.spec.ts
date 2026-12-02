import { expect, test } from '@playwright/test';
import { gotoPitchLesson } from './navigation';
import { expectSilentOutput, observeOutput } from './web-audio';

test('moves only the chosen quarter note up and down the staff in silence', async ({ page }) => {
  await observeOutput(page);
  await gotoPitchLesson(page);
  await page.getByRole('button', { name: 'Open rhythm lesson' }).press('Enter');
  const lesson = page.getByRole('region', { name: 'Quarter notes and quarter rests' });
  await lesson.getByRole('button', { name: 'Beat 2, quarter rest' }).press('Space');
  await lesson.getByRole('button', { name: 'Beat 3, quarter note' }).press('Space');
  const change = lesson.getByRole('region', { name: 'Pitch change' });
  await expect(change.getByText('Choose a note, then move it up or down.')).toBeVisible();
  const measure = change.getByRole('group', { name: /^4\/4 measure/ });
  const symbols = measure.locator('.vf-stavenote');
  await expect(symbols).toHaveCount(4);
  for (const [index, glyph] of ['\uE0A4', '\uE4E5', '\uE0A4', '\uE4E5'].entries()) {
    await expect(symbols.nth(index)).toContainText(glyph);
  }

  const first = change.getByRole('button', { name: /^Beat 1, / });
  const second = change.getByRole('button', { name: /^Beat 3, / });
  const up = change.getByRole('button', { name: 'Move note up' });
  const down = change.getByRole('button', { name: 'Move note down' });
  await expect(change.getByRole('button', { name: /^Beat [24], / })).toHaveCount(0);
  await expect(up).toBeDisabled();
  await expect(down).toBeDisabled();
  const noteHeight = () => symbols.nth(2).evaluate(note =>
    note.getBoundingClientRect().top - note.closest('svg')!.getBoundingClientRect().top,
  );
  const originalHeight = await noteHeight();

  await expectSilentOutput(page, 2000, async () => {
    await first.press('Space');
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await second.press('Enter');
    await expect(first).toHaveAttribute('aria-pressed', 'false');
    await expect(second).toHaveAttribute('aria-pressed', 'true');
    expect(await second.evaluate(element => getComputedStyle(element, '::before').borderTopColor)).toBe('rgb(244, 196, 48)');
    await expect(down).toBeDisabled();

    for (const pitch of ['D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5']) {
      await second.press('ArrowUp');
      await expect(second).toHaveAccessibleName(`Beat 3, ${pitch}`);
    }
    await expect(first).toBeDisabled();
    await expect(up).toBeDisabled();
    await second.press('ArrowUp');
    await expect(second).toHaveAccessibleName('Beat 3, C5');
  });

  expect(await noteHeight()).toBeLessThan(originalHeight);
  await expect(first).toHaveAccessibleName('Beat 1, C4');
  await expect(second).toBeEmpty();
  await expect(change.getByRole('status').filter({ hasText: 'Beat 3, C5' })).toBeAttached();

  for (const pitch of ['B4', 'A4', 'G4', 'F4', 'E4', 'D4', 'C4']) {
    await second.press('ArrowDown');
    await expect(second).toHaveAccessibleName(`Beat 3, ${pitch}`);
  }
  await expect(down).toBeDisabled();
  await second.press('ArrowDown');
  await expect(second).toHaveAccessibleName('Beat 3, C4');
  await expect(first).toBeDisabled();

  await up.press('Space');
  await expect(second).toHaveAccessibleName('Beat 3, D4');
  await change.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(second).toHaveAccessibleName('Beat 3, C4');
  await expect(second).toHaveAttribute('aria-pressed', 'false');
  await expect(first).toBeEnabled();
  await expect(first).toBeFocused();
  await expect(up).toBeDisabled();
});

test.describe('German pitch change with touch input', () => {
  test.use({ locale: 'de-AT', hasTouch: true, viewport: { width: 320, height: 700 } });

  test('moves and resets the first note using the German pitch name', async ({ page }) => {
    await gotoPitchLesson(page);
    await page.getByRole('button', { name: 'Rhythmuslektion öffnen' }).tap();
    const change = page.getByRole('region', { name: 'Tonhöhe ändern' });
    const first = change.getByRole('button', { name: /^Schlag 1, / });
    const second = change.getByRole('button', { name: /^Schlag 3, / });
    const up = change.getByRole('button', { name: 'Note nach oben bewegen' });
    const down = change.getByRole('button', { name: 'Note nach unten bewegen' });

    await expect(change.getByText('Wähle eine Note und bewege sie nach oben oder unten.')).toBeVisible();
    await first.tap();
    for (const pitch of ['D4', 'E4', 'F4', 'G4', 'A4', 'H4']) {
      await up.tap();
      await expect(first).toHaveAccessibleName(`Schlag 1, ${pitch}`);
    }
    await expect(second).toBeDisabled();
    await expect(up).toHaveCSS('min-height', '44px');
    await expect(down).toHaveCSS('min-height', '44px');
    await down.tap();
    await expect(first).toHaveAccessibleName('Schlag 1, A4');
    await change.getByRole('button', { name: 'Erneut versuchen' }).tap();
    await expect(first).toHaveAccessibleName('Schlag 1, C4');
    await expect(second).toBeEnabled();
    await expect(up).toBeDisabled();
  });
});
