import { expect, test, type Page } from '@playwright/test';
import { drumOutputStepTone, observeOutput } from './web-audio';

test.use({ storageState: { cookies: [], origins: [] } });

const melody = '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';
const promptText = 'Drag a note up or down.';

async function openJoinIn(page: Page) {
  await page.addInitScript(() => { Object.assign(window, { __introStart: 'join-in' }); });
  await page.goto('/');
  return page.locator('#intro');
}

async function sourceText(page: Page) {
  return (await page.locator('#intro .cm-line').allTextContents()).join('\n');
}

test('plays the edited note when its measure next comes around and brings in growth', async ({ page }) => {
  await observeOutput(page, 'audible');
  const intro = await openJoinIn(page);
  const prompt = intro.getByText(promptText, { exact: true });
  await expect(prompt).toBeHidden();
  const original = await sourceText(page);
  expect(original).toContain(melody);
  await intro.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(prompt).toBeVisible();

  const band = intro.getByRole('group', { name: 'Staff Band', exact: true });
  await band.getByRole('button', { name: 'Measure 1, beat 1, C4', exact: true }).press('ArrowUp');
  const edited = original.replace('<[c4 e4', '<[d4 e4');
  await expect.poll(() => sourceText(page)).toBe(edited);
  await expect(prompt).toBeVisible();
  const updatedMeasure = band.getByRole('group', { name: /^Measure 1: D4 quarter note/ });
  await expect(updatedMeasure.locator('.staff-band-notehead').first()).toHaveAttribute('data-sounding', '', { timeout: 3500 });
  // The Intro starts on the second measure. The edited first note sounds
  // when measure 1 returns, sixteen sixteenths later.
  const before = await drumOutputStepTone(page, 0.25, 293.66);
  expect(await drumOutputStepTone(page, 16.25, 293.66)).toBeGreaterThan(before + 0.005);
  await expect(prompt).toBeHidden({ timeout: 5000 });

  await expect.poll(() => sourceText(page)).toMatch(/\.r(?:oo?m?)?\._staff/);
  const marks = await intro.evaluateHandle(element => {
    const seen = new Set<string>();
    const collect = () => element.querySelectorAll('.learning-code-sounding').forEach(mark => seen.add(mark.textContent ?? ''));
    new MutationObserver(collect).observe(element, { childList: true, subtree: true, attributes: true });
    return seen;
  });
  const secondC4 = band.getByRole('button', { name: 'Measure 2, beat 4, C4', exact: true });
  await secondC4.press('ArrowUp');
  await expect.poll(() => sourceText(page), { timeout: 8500 }).toContain(
    '<[d4 e4 g4 a4] [g4 f4 d4 d4]>").s("marimba").room(0.5)._staff()',
  );
  await expect(band.getByRole('button', { name: 'Measure 2, beat 4, D4', exact: true })).toBeVisible({ timeout: 4000 });
  const highlighted = await marks.evaluate(seen => Array.from(seen));
  expect(highlighted).toContain('hh');
  expect(highlighted.filter(token => !/^(?:[a-g][24]|marimba|bass|bd|sd|hh|8)$/.test(token))).toEqual([]);
  await marks.dispose();
});

test('continues after the seven-measure hold without input', async ({ page }) => {
  test.setTimeout(27_000);
  const intro = await openJoinIn(page);
  await intro.getByRole('button', { name: 'Go', exact: true }).click();
  const prompt = intro.getByText(promptText, { exact: true });
  const began = Date.now();
  await expect(prompt).toBeVisible();
  await expect(prompt).toBeHidden({ timeout: 18_000 });
  expect(Date.now() - began).toBeGreaterThan(13_500);
  await expect.poll(() => sourceText(page), { timeout: 5500 }).toContain(melody.replace('._staff()', '.room(0.5)._staff()'));
});

test.describe('German phone', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Native touch drag input uses Chromium CDP');
  test.use({ locale: 'de-DE', hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('holds both melody measures and previews a localized touch edit', async ({ page }) => {
    const intro = await openJoinIn(page);
    const original = await sourceText(page);
    await intro.getByRole('button', { name: 'Los', exact: true }).tap();
    await expect(intro.getByText('Zieh eine Note nach oben oder unten.', { exact: true })).toBeVisible();
    const band = intro.getByRole('group', { name: 'Notenband', exact: true });
    const measures = band.getByRole('group', { name: /^Takt [12]:/ });
    await expect(measures).toHaveCount(2);
    await expect(band.locator('[data-sounding]')).toHaveCount(1);

    const target = band.getByRole('button', { name: 'Takt 1, Schlag 4, A4', exact: true });
    await target.scrollIntoViewIfNeeded();
    const bounds = (await target.boundingBox())!;
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    const y = bounds.y + bounds.height / 2;
    const x = bounds.x + bounds.width / 2;
    const scroll = await page.evaluate(() => window.scrollY);
    const boxes = await Promise.all((await measures.all()).map(measure => measure.boundingBox()));
    const session = await page.context().newCDPSession(page);
    try {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 5 }] });
      await expect(band.getByRole('status')).toHaveText('H4');
      expect(await Promise.all((await measures.all()).map(measure => measure.boundingBox()))).toEqual(boxes);
      expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await session.detach();
    }
    await expect.poll(() => sourceText(page)).toBe(original.replace('g4 a4]', 'g4 b4]'));
  });
});
