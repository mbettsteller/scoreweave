import { expect, test, type Locator } from '@playwright/test';
import { expectSilentOutput, observeOutput } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

function noteheadY(notehead: Locator) {
  return notehead.evaluate(element => {
    const glyph = element.querySelector('text')!;
    return new DOMPoint(0, glyph.y.baseVal.getItem(0).value).matrixTransform(glyph.getScreenCTM()!).y;
  });
}

test('a wrong keyboard answer shows the picked pitch and keeps the asked note unlabelled', async ({ page }) => {
  await observeOutput(page);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Read three notes' }).press('Enter');

  const detour = page.getByRole('region', { name: 'Read three notes' });
  const staff = detour.getByRole('img', { name: 'Four-measure melody in 4/4' });
  const asked = staff.locator('[data-asked]');
  const answers = detour.getByRole('group', { name: 'Your answer' });
  const g = answers.getByRole('button', { name: 'G', exact: true });
  const gBounds = (await asked.boundingBox())!;
  await g.press('Space');
  await expect(asked).toHaveAttribute('data-note', '14');
  await expectSilentOutput(page, 1350, () => g.press('Enter'));

  const ghost = staff.locator('.reading-ghost-note .vf-notehead');
  await expect(ghost).toBeVisible();
  const ghostBounds = (await ghost.boundingBox())!;
  expect(await noteheadY(ghost)).toBeCloseTo(gBounds.y + gBounds.height / 2);
  const aBounds = (await asked.boundingBox())!;
  expect(Math.abs(ghostBounds.x + ghostBounds.width / 2 - (aBounds.x + aBounds.width / 2))).toBeLessThan(30);
  await expect(detour.getByRole('status').filter({ hasText: /^G$/ })).toBeVisible();
  await expect(detour.getByRole('status').filter({ hasText: /^A$/ })).toHaveCount(0);
  await expect(asked).toHaveAttribute('data-note', '14');
  await expect(g).toBeFocused();
});

test.describe('German touch answers', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('replaces a labelled H ghost with a C4 ledger note and removes the ghost on a correct pick', async ({ page }) => {
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Drei Noten lesen' }).tap();

    const detour = page.getByRole('region', { name: 'Drei Noten lesen' });
    const score = detour.locator('.demo-score-scroll');
    const staff = detour.locator('#demo-staff');
    const asked = staff.locator('[data-asked]');
    const ghost = staff.locator('.reading-ghost-note');
    const head = ghost.locator('.vf-notehead');
    const ledger = ghost.locator(':scope > path');
    const answers = detour.getByRole('group', { name: 'Deine Antwort' });
    const pick = (letter: string) => answers.getByRole('button', { name: letter, exact: true }).tap();
    const label = (letter: RegExp) => detour.getByRole('status').filter({ hasText: letter });

    const scoreBounds = (await score.boundingBox())!;
    await pick('H');
    await expect(ghost).toHaveCount(1);
    const hBounds = (await head.boundingBox())!;
    // The SVG text box includes the music font's vertical metrics beyond the visible glyph.
    expect(hBounds.x).toBeGreaterThanOrEqual(scoreBounds.x);
    expect(hBounds.x + hBounds.width).toBeLessThanOrEqual(scoreBounds.x + scoreBounds.width);
    await expect(asked).toBeInViewport({ ratio: 1 });
    await expect(label(/^H$/)).toBeInViewport({ ratio: 1 });
    await expect(ledger).toHaveCount(0);

    for (const letter of ['D', 'F', 'E', 'A', 'C']) await pick(letter);
    await expect(asked).toHaveAttribute('data-note', '13');
    await expect(ghost).toHaveCount(1);
    await expect(label(/^H$/)).toHaveCount(0);
    await expect(label(/^C$/)).toBeInViewport({ ratio: 1 });
    const ledgerBounds = (await ledger.boundingBox())!;
    const headBounds = (await head.boundingBox())!;
    const askedBounds = (await asked.boundingBox())!;
    expect(ledgerBounds.width).toBeGreaterThan(headBounds.width);
    expect(ledgerBounds.x + ledgerBounds.width).toBeLessThanOrEqual(scoreBounds.x + scoreBounds.width);
    // Firefox and Chromium include different stroke extents in the path's bounding box.
    const ledgerY = await ghost.evaluate(element => {
      const line = element.querySelector<SVGPathElement>(':scope > path')!;
      return line.getPointAtLength(line.getTotalLength() / 2).matrixTransform(line.getScreenCTM()!).y;
    });
    expect(ledgerY).toBeCloseTo(await noteheadY(head));
    expect(ledgerY).toBeCloseTo(askedBounds.y + askedBounds.height / 2 + 20);

    await pick('G');
    await expect(ghost).toHaveCount(0);
    await expect(label(/^C$/)).toHaveCount(0);
    await expect(label(/^G$/)).toBeVisible();
    await expect(asked).toHaveAttribute('data-note', '14');
  });
});
