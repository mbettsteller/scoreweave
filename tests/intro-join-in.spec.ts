import { expect, test, type Page } from '@playwright/test';
import { drumOutputStepTone, observeOutput } from './web-audio';

test.use({ storageState: { cookies: [], origins: [] } });

const melody = '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';
const promptText = 'Drag a note up or down.';
const stepsPerMeasure = 16;
const twoMeasuresMs = 8 * 60_000 / 112;

async function openJoinIn(page: Page) {
  await page.addInitScript(() => { Object.assign(window, { __introStart: 'join-in' }); });
  await page.goto('/');
  return page.locator('#intro');
}

async function sourceText(page: Page) {
  return (await page.locator('#intro .cm-line').allTextContents()).join('\n');
}

test('plays the edited pitch at its next occurrence without jumping the melody', async ({ page }) => {
  await observeOutput(page, 'audible');
  const intro = await openJoinIn(page);
  const prompt = intro.getByText(promptText, { exact: true });
  await expect(prompt).toBeHidden();
  const original = await sourceText(page);
  expect(original).toContain(melody);
  await intro.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(prompt).toBeVisible();

  const band = intro.getByRole('group', { name: 'Staff Band', exact: true });
  const firstMeasure = band.getByRole('group', { name: /^Measure 1: C4 quarter note/ });
  await expect(firstMeasure.locator('.staff-band-notehead').first()).toHaveAttribute('data-sounding', '', { timeout: 5000 });
  await band.getByRole('button', { name: 'Measure 1, beat 1, C4', exact: true }).press('ArrowUp');
  const edited = original.replace('<[c4 e4', '<[d4 e4');
  await expect.poll(() => sourceText(page)).toBe(edited);
  await expect(prompt).toBeVisible();

  // Join-in starts on measure 2. Edit after the next C4 has begun, so measure 2
  // must play once more before the D4. Read the recorded downbeats of those bars.
  const downbeats = [
    { step: stepsPerMeasure, pitch: 261.63, otherPitch: 293.66, note: 'original C4' },
    { step: 2 * stepsPerMeasure, pitch: 392, otherPitch: 293.66, note: 'intervening G4' },
    { step: 3 * stepsPerMeasure, pitch: 293.66, otherPitch: 261.63, note: 'edited D4' },
  ];
  // The mixed downbeat opens with percussion. Measure the strongest tone in
  // the marimba's attack, before the next quarter note can enter the window.
  const attack = { fromMs: 16, toMs: 96 };
  const captureTimeout = Math.ceil(twoMeasuresMs) + 500;
  const updatedMeasure = band.getByRole('group', { name: /^Measure 1: D4 quarter note/ });
  await Promise.all([
    expect(updatedMeasure.locator('.staff-band-notehead').first()).toHaveAttribute('data-sounding', '', { timeout: captureTimeout }),
    ...downbeats.map(async ({ step, pitch, otherPitch, note }) => {
      const [heard, alternative] = await Promise.all([
        drumOutputStepTone(page, step, pitch, captureTimeout, attack),
        drumOutputStepTone(page, step, otherPitch, captureTimeout, attack),
      ]);
      expect(heard, note).toBeGreaterThan(Math.max(0.03, alternative));
    }),
  ]);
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

test('plays an edited second-measure note on its next occurrence within the two-measure phrase', async ({ page }) => {
  await observeOutput(page, 'audible');
  const intro = await openJoinIn(page);
  await intro.getByRole('button', { name: 'Go', exact: true }).click();
  const band = intro.getByRole('group', { name: 'Staff Band', exact: true });
  const first = band.getByRole('group', { name: /^Measure 1:/ }).locator('.staff-band-notehead').first();
  await band.getByRole('button', { name: 'Measure 2, beat 1, G4', exact: true }).press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => sourceText(page)).toContain('[b4 f4 d4 c4]');
  await expect(first).toHaveAttribute('data-sounding', '', { timeout: 3500 });
  const between = await drumOutputStepTone(page, 16.25, 493.88);
  const edited = band.getByRole('group', { name: /^Measure 2: B4 quarter note/ }).locator('.staff-band-notehead').first();
  await expect(edited).toHaveAttribute('data-sounding', '', { timeout: 3000 });
  expect(await drumOutputStepTone(page, 32.25, 493.88)).toBeGreaterThan(between + 0.005);
});

test('holds the Staff Band in place while growth begins during a drag', async ({ page }) => {
  const intro = await openJoinIn(page);
  await intro.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(intro.getByText(promptText, { exact: true })).toBeVisible();
  const band = intro.getByRole('group', { name: 'Staff Band', exact: true });
  const measures = band.getByRole('group', { name: /^Measure [12]:/ });
  const boxes = async () => Promise.all((await measures.all()).map(node => node.boundingBox()));
  await band.getByRole('button', { name: 'Measure 1, beat 1, C4', exact: true }).press('ArrowUp');
  const held = await band.getByRole('button', { name: 'Measure 2, beat 4, C4', exact: true }).boundingBox();
  const x = held!.x + held!.width / 2;
  const y = held!.y + held!.height / 2;
  const before = await boxes();
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x, y - 5);
    await expect(band.locator('.staff-band-drag-preview')).toBeVisible();
    await expect(page.locator('#intro-label')).toHaveText('Add reverb', { timeout: 5000 });
    expect(await boxes()).toEqual(before);
    await expect(band.locator('.staff-band-drag-preview')).toBeVisible();
  } finally {
    await page.mouse.move(x, y);
    await page.mouse.up();
  }
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Loom in ${colorScheme}`, () => {
    test.use({ colorScheme });

    test('distinguishes the dragged preview from the playing note', async ({ page }) => {
      const intro = await openJoinIn(page);
      await intro.getByRole('button', { name: 'Go', exact: true }).click();
      const band = intro.getByRole('group', { name: 'Staff Band', exact: true });
      const note = band.getByRole('button', { name: 'Measure 1, beat 4, A4', exact: true });
      await note.scrollIntoViewIfNeeded();
      const bounds = (await note.boundingBox())!;
      const x = bounds.x + bounds.width / 2;
      const y = bounds.y + bounds.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      try {
        await page.mouse.move(x, y - 5);
        await expect(band.getByRole('status')).toHaveText('B4');
        await expect.poll(() => band.evaluate(element => {
          const preview = element.querySelector('.staff-band-drag-preview ellipse');
          const sounding = element.querySelector('.loom-staff-knot:has(+ .staff-band-notehead[data-sounding])');
          if (!preview || !sounding) return;
          const draggedStyle = getComputedStyle(preview);
          const playingStyle = getComputedStyle(sounding);
          return {
            previewHasOutline: draggedStyle.stroke !== 'none' && parseFloat(draggedStyle.strokeWidth) > 0,
            previewIsDashed: draggedStyle.strokeDasharray !== 'none',
            playingHasFill: playingStyle.display !== 'none' && playingStyle.fill !== 'none',
            playingIsDashed: playingStyle.strokeDasharray !== 'none',
          };
        })).toEqual({
          previewHasOutline: true,
          previewIsDashed: true,
          playingHasFill: true,
          playingIsDashed: false,
        });
      } finally {
        await page.mouse.move(x, y);
        await page.mouse.up();
      }
    });
  });
}

test('still sounds the learner’s pitch on a later pass after adding reverb', async ({ page }) => {
  await observeOutput(page, 'audible');
  const intro = await openJoinIn(page);
  await intro.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(intro.getByText(promptText, { exact: true })).toBeVisible();
  await intro.getByRole('button', { name: 'Measure 1, beat 1, C4', exact: true }).press('ArrowUp');
  await expect.poll(() => sourceText(page), { timeout: 12_000 }).toContain(
    '<[d4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba").room(0.5)._staff()',
  );

  // Join-in starts with Measure 2. Seven measures later, Measure 1 returns
  // with reverb already applied and the full melody still playing.
  const downbeat = 7 * stepsPerMeasure;
  const attack = { fromMs: 16, toMs: 96 };
  const [edited, original] = await Promise.all([
    drumOutputStepTone(page, downbeat, 293.66, 12_000, attack),
    drumOutputStepTone(page, downbeat, 261.63, 12_000, attack),
  ]);
  expect(edited).toBeGreaterThan(Math.max(0.03, original));
});

test('advances the fade and hand-over when the learner joins early', async ({ page }) => {
  test.setTimeout(45_000);
  await observeOutput(page, 'audible');
  const intro = await openJoinIn(page);
  const began = Date.now();
  await intro.getByRole('button', { name: 'Go', exact: true }).click();
  await intro.getByRole('button', { name: 'Measure 1, beat 1, C4', exact: true }).press('ArrowUp');
  await expect.poll(() => sourceText(page), { timeout: 20_000 }).toContain('hh*16');
  // Sample the same note two measures apart across the earlier fade.
  const before = await drumOutputStepTone(page, 153, 392, 12_000);
  const fading = await drumOutputStepTone(page, 185, 392);
  expect(before).toBeGreaterThan(0.005);
  expect(fading).toBeLessThan(before);
  await expect(page.getByRole('heading', { name: 'Give the beat a voice.' })).toBeVisible({ timeout: 12_000 });
  const elapsed = Date.now() - began;
  expect(elapsed).toBeGreaterThan(23_000);
  expect(elapsed).toBeLessThan(32_000);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`German phone in ${colorScheme}`, () => {
    test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 844 }, colorScheme });

    test('fits both measures, the prompt and the piano roll in the viewport', async ({ page }) => {
      const intro = await openJoinIn(page);
      await intro.getByRole('button', { name: 'Los', exact: true }).tap();
      const band = intro.getByRole('group', { name: 'Notenband', exact: true });
      await expect(intro.getByText('Zieh eine Note nach oben oder unten.', { exact: true })).toBeInViewport({ ratio: 1 });
      const measures = band.getByRole('group', { name: /^Takt [12]:/ });
      await expect(measures).toHaveCount(2);
      for (const measure of await measures.all()) await expect(measure).toBeInViewport({ ratio: 1 });
      for (const label of ['Die Melodie', 'Die Trommeln', 'Der Bass']) {
        await expect(intro.getByRole('textbox').getByText(label, { exact: true })).toBeInViewport({ ratio: 1 });
      }
      // WebKit can round the card's intersection area down at fractional pixel bounds.
      await expect(intro.getByRole('img', { name: 'Klavierrolle des Intros', exact: true })).toBeInViewport({ ratio: 0.99 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    });
  });
}

test.describe('Phone', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('tapping the code and Staff Band keeps focus out of editable fields', async ({ page }) => {
    const intro = await openJoinIn(page);
    const editableFocus = await intro.evaluateHandle(element => {
      const seen: string[] = [];
      element.addEventListener('focusin', ({ target }) => {
        if (target instanceof HTMLElement && (target.isContentEditable
          || target.matches('input:enabled:not([readonly]), textarea:enabled:not([readonly])'))) {
          seen.push(target.tagName);
        }
      });
      return seen;
    });

    await intro.getByRole('button', { name: 'Go', exact: true }).tap();
    await intro.getByRole('textbox').locator('.cm-line').filter({ hasText: 'setcpm' }).tap();
    const band = intro.getByRole('group', { name: 'Staff Band', exact: true });
    await band.getByRole('button', { name: 'Measure 1, beat 1, C4', exact: true }).tap();
    expect(await editableFocus.jsonValue()).toEqual([]);
    await editableFocus.dispose();
  });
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
