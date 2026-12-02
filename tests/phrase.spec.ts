import { expect, test } from '@playwright/test';
import { gotoPitchLesson } from './navigation';

test('eight written quarters span two four-beat cycles at 60 BPM', async () => {
  const { miniSource, phrase } = await import('../src/phrase');
  expect(miniSource).toBe('<[c4 d4 e4 f4] [g4 a4 b4 c5]>');
  expect(phrase.map(note => [note.name, note.start, note.end])).toEqual([
    ['C4', 0, 1], ['D4', 1, 2], ['E4', 2, 3], ['F4', 3, 4],
    ['G4', 4, 5], ['A4', 5, 6], ['B4', 6, 7], ['C5', 7, 8],
  ]);
});

test('both measures can be auditioned from each view', async ({ page }) => {
  await gotoPitchLesson(page);
  const staff = page.getByRole('region', { name: 'Staff', exact: true });
  await expect(staff.locator('.vf-stavenote')).toHaveCount(8);
  for (const name of ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5']) {
    for (const view of ['staff', 'piano']) {
      await page.getByRole('button', { name: name + ' on the ' + view }).click();
      await expect(page.locator('button[aria-pressed=true]')).toHaveCount(2);
      await expect(page.locator('mark')).toHaveText(name.toLowerCase());
    }
  }
});

test('keyboard transport stops twice and replays the full phrase once', async ({ page }) => {
  await gotoPitchLesson(page);
  const play = page.getByRole('button', { name: 'Play phrase' });
  const stop = page.getByRole('button', { name: 'Stop' });
  await expect(play).toBeVisible();
  await play.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('mark')).toHaveText('d4');
  await page.keyboard.press('Tab');
  await expect(stop).toBeFocused();
  await expect(stop).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await expect(page.locator('mark, button[aria-pressed=true]')).toHaveCount(0);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Space');
  for (const name of ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5']) {
    await expect(page.locator('mark')).toHaveText(name.toLowerCase());
    for (const view of ['staff', 'piano']) {
      await expect(page.getByRole('button', { name: name + ' on the ' + view })).toHaveAttribute('aria-pressed', 'true');
    }
  }
  await expect(page.locator('mark, button[aria-pressed=true]')).toHaveCount(0);
  await expect(page.getByRole('status')).toBeEmpty();
});

for (const width of [320, 360]) {
  test(`the staff keeps selected pitches fully visible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await gotoPitchLesson(page);
    const staffViewport = page.getByRole('region', { name: 'Staff', exact: true }).locator('.score-scroll');
    await expect(staffViewport.locator('.vf-clef')).toHaveCount(2);
    for (const pitch of ['C5', 'C4']) {
      const staffNote = page.getByRole('button', { name: pitch + ' on the staff' });
      await expect(staffNote).toBeVisible();
      await expect(staffNote).toBeInViewport({ ratio: 1 });
      await page.getByRole('button', { name: pitch + ' on the piano' }).click();
      await expect(staffNote).toHaveAttribute('aria-pressed', 'true');
      await expect(staffNote).toBeInViewport({ ratio: 1 });
    }

    expect(await staffViewport.evaluate(viewport => viewport.scrollWidth - viewport.clientWidth)).toBe(0);
    const visibleNote = page.getByRole('button', { name: 'D4 on the staff' });
    await expect(visibleNote).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'D4 on the piano' }).click();
    await expect(visibleNote).toHaveAttribute('aria-pressed', 'true');
    expect(await staffViewport.evaluate(viewport => viewport.scrollLeft)).toBe(0);
  });
}
