import { expect, test, type Locator } from '@playwright/test';
import { gotoPitchLesson } from './navigation';

test.use({ hasTouch: true });

async function expectNoteTargetsFit(staff: Locator, notes: Locator) {
  const available = (await staff.boundingBox())!;
  const bounds = await Promise.all((await notes.all()).map(note => note.boundingBox()));
  // Bounding boxes in each engine can differ by a fraction of a CSS pixel.
  const rounding = 0.01;
  for (const [index, target] of bounds.entries()) {
    expect(target).not.toBeNull();
    expect(target!.width).toBeGreaterThanOrEqual(44 - rounding);
    expect(target!.height).toBeGreaterThanOrEqual(44 - rounding);
    expect(target!.x).toBeGreaterThanOrEqual(available.x - rounding);
    expect(target!.x + target!.width).toBeLessThanOrEqual(available.x + available.width + rounding);
    const previous = bounds[index - 1];
    if (previous && Math.abs(previous.y - target!.y) < 44) {
      expect(target!.x - previous.x).toBeGreaterThanOrEqual(44 - rounding);
    }
  }
  expect(await staff.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
}

test('fits the pitch and rhythm note targets on a 390px phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoPitchLesson(page);
  const staff = page.getByRole('region', { name: 'Staff', exact: true }).locator('.score-scroll');
  const notes = staff.getByRole('button', { name: /on the staff/ });
  await expect(notes).toHaveCount(8);
  await expectNoteTargetsFit(staff, notes);
  await expect(staff.locator('.vf-clef')).toHaveCount(2);
  await notes.last().tap();
  await expect(notes.last()).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Open rhythm lesson' }).press('Enter');
  const rhythmStaff = page.locator('#rhythm-staff').locator('..');
  const beats = rhythmStaff.getByRole('button', { name: /^Beat / });
  await expect(beats).toHaveCount(4);
  await expectNoteTargetsFit(rhythmStaff, beats);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`paints the ${scheme} notation and clears its playback knot on Stop`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await gotoPitchLesson(page);
    const staff = page.getByRole('region', { name: 'Staff', exact: true });
    const first = staff.getByRole('button', { name: 'C4 on the staff' });
    const threads = staff.locator('.vf-stave > path, .vf-stavenote > path');
    const ink = scheme === 'light' ? 'rgb(27, 33, 82)' : 'rgb(245, 239, 225)';
    const teal = scheme === 'light' ? 'rgb(14, 138, 134)' : 'rgb(63, 208, 195)';
    await expect(threads.first()).toHaveCSS('stroke', teal);
    await expect(staff.locator('.vf-stavenote > path').first()).toHaveCSS('stroke', teal);
    await expect(staff.locator('.vf-stem path').first()).toHaveCSS('stroke', ink);
    await expect(staff.locator('.vf-clef text').first()).toHaveCSS('fill', ink);
    await expect(staff.locator('.loom-staff-peg').first()).toHaveCSS('fill', 'rgb(244, 196, 48)');

    await page.getByRole('button', { name: 'Play phrase' }).press('Enter');
    await expect(first).toHaveAttribute('data-active', '');
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    const decoration = await first.evaluate(element => ({
      ring: getComputedStyle(element, '::before').borderStyle,
      knot: getComputedStyle(element, '::after').backgroundColor,
      animation: getComputedStyle(element, '::after').animationName,
    }));
    expect(decoration).toEqual({ ring: 'dashed', knot: 'rgb(244, 196, 48)', animation: 'none' });
    await page.getByRole('button', { name: 'Stop', exact: true }).press('Enter');
    await expect(staff.locator('[data-active]')).toHaveCount(0);
  });
}
