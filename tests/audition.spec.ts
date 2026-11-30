import { expect, test } from '@playwright/test';
import { gotoPitchLesson } from './navigation';

import { expectPianoPitch, observeOutput } from './web-audio';

test.beforeEach(async ({ page }) => observeOutput(page));

test('the first requested note sounds while the piano sample loads cold from the app', async ({ page }) => {
  const samples: string[] = [];
  await page.route('**/*.wav', async route => {
    samples.push(route.request().url());
    await new Promise(resolve => setTimeout(resolve, 250));
    await route.continue();
  });
  await gotoPitchLesson(page);
  await page.getByRole('button', { name: 'C4 on the piano' }).click();
  await expectPianoPitch(page, 261.63);
  expect(samples).toHaveLength(1);
  expect(new URL(samples[0]).origin).toBe(new URL(page.url()).origin);
  await expect(page.locator('#pattern')).toContainText('.s("piano")');
});

test('the scale sounds each written pitch on the sampled piano', async ({ page }) => {
  await gotoPitchLesson(page);
  const pitches: Record<string, number> = {
    c4: 261.63, d4: 293.66, e4: 329.63, f4: 349.23,
    g4: 392, a4: 440, b4: 493.88, c5: 523.25,
  };
  // Sample inside the page so the driver cannot miss a brief piano attack between commands.
  const listen = page.evaluate(async pitches => {
    const marked = new Set<string>();
    const heard = new Set<string>();
    const deadline = performance.now() + 11000;
    const noteCount = Object.keys(pitches).length;
    while (heard.size < noteCount && performance.now() < deadline) {
      const note = document.querySelector('#pattern mark')?.textContent;
      if (note && !heard.has(note)) {
        marked.add(note);
        const pitch = pitches[note];
        const fundamental = window.outputLevelNear!(pitch);
        const harmonic = Math.max(window.outputLevelNear!(2 * pitch), window.outputLevelNear!(3 * pitch));
        if (fundamental > -52 && harmonic > -60) heard.add(note);
      }
      await new Promise(resolve => setTimeout(resolve, 12));
    }
    return { marked: [...marked], heard: [...heard] };
  }, pitches);
  await page.getByRole('button', { name: 'Play phrase' }).click();
  const result = await listen;
  expect(result.marked).toEqual(Object.keys(pitches));
  expect(result.heard).toEqual(Object.keys(pitches));
});

for (const view of ['staff', 'piano'] as const) {
  for (const input of ['pointer', 'keyboard'] as const) {
    test(`auditions C4 from the ${view} by ${input}`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await gotoPitchLesson(page);

      const staff = page.getByRole('button', { name: 'C4 on the staff' });
      const piano = page.getByRole('button', { name: 'C4 on the piano' });
      const token = page.locator('code mark');
      const pitch = () => page.evaluate(() => window.outputPitch?.() ?? 0);
      await expect(staff).toHaveAttribute('aria-pressed', 'false');
      await expect(piano).toHaveAttribute('aria-pressed', 'false');
      await expect(token).toHaveCount(0);
      expect(await pitch()).toBe(0);

      const control = view === 'staff' ? staff : piano;
      if (input === 'keyboard') {
        await page.keyboard.press('Tab');
        await expect(staff).toBeFocused();
        if (view === 'piano') {
          for (let i = 0; i < 8; i++) await page.keyboard.press('Tab');
        }
        await expect(control).toBeFocused();
        await expect(control).toHaveCSS('outline-style', 'solid');
        await page.keyboard.press(view === 'staff' ? 'Enter' : 'Space');
      } else {
        await control.click();
      }

      await expectPianoPitch(page, 261.63);
      await expect(staff).toHaveAttribute('aria-pressed', 'true');
      await expect(piano).toHaveAttribute('aria-pressed', 'true');
      await expect(token).toHaveText('c4');
      await expect(token).toHaveCSS('outline-style', 'solid');
      await expect.poll(pitch).toBe(0);
      await expect(page.getByRole('status')).toBeEmpty();
      expect(errors).toEqual([]);
    });
  }
}

test('engraves middle C on the first ledger line below the treble staff', async ({ page }) => {
  await gotoPitchLesson(page);
  await expect(page.getByRole('button', { name: 'C4 on the staff' })).toBeVisible();

  const position = await page.locator('#staff-art svg').evaluate(svg => {
    const staffLines = [...svg.querySelector('.vf-stave')!.querySelectorAll<SVGPathElement>(':scope > path')]
      .map(line => line.getBBox().y).sort((a, b) => a - b);
    const ledger = svg.querySelector<SVGPathElement>('.vf-stavenote > path')!.getBBox();
    const head = svg.querySelector<SVGTextElement>('.vf-notehead text')!;
    return {
      numberOfStaffLines: staffLines.length,
      ledgerOffset: ledger.y - staffLines[4],
      staffSpacing: staffLines[4] - staffLines[3],
      headOffset: head.y.baseVal.getItem(0).value - ledger.y,
      ledgerSpansHead: ledger.x < head.getBBox().x
        && ledger.x + ledger.width > head.getBBox().x + head.getBBox().width,
      clef: svg.querySelector('.vf-clef text')?.textContent,
    };
  });

  expect(position.numberOfStaffLines).toBe(5);
  expect(Math.abs(position.ledgerOffset - position.staffSpacing)).toBeLessThanOrEqual(0.5);
  expect(position.headOffset).toBe(0);
  expect(position.ledgerSpansHead).toBe(true);
  expect(position.clef).toBe('\uE050'); // SMuFL G clef
});
