import { expect, test, type Page, type Request } from '@playwright/test';
import { gotoLearningEditor, openLearningEditor } from './navigation';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';

const startMelody = '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';

test('opens the Code tile beside Exercises with the Backstage melody and its inline Staff Band', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  await expect(editor.getByRole('textbox', { name: /strudel[ -]code/i })).toContainText('setcpm(112/4)');
  await expect(editor.getByRole('textbox')).toContainText(startMelody);
  const band = editor.getByRole('group', { name: /^(Staff Band|Notenband)$/ });
  await expect(band.getByRole('group', { name: /^(Measure|Takt) 1: C4 / })).toBeVisible();
  await expect(editor.getByRole('button', { name: /^(Play|Abspielen)$/ })).toBeVisible();
  await editor.getByRole('button', { name: /back to backstage|zurück.*backstage/i }).click();
  await expect(page.getByRole('navigation').getByRole('button', { name: /^(Exercises|Übungen)$/ })).toBeVisible();
});

declare global {
  interface Window {
    learningOnsets: number[];
    learningOutputBeat: number;
    learningRenderBeat: number;
  }
}

async function controlOutputClock(page: Page) {
  await page.addInitScript(() => {
    window.learningOnsets = [];
    window.learningOutputBeat = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration?: number) {
      if (this.buffer && when > 0) window.learningOnsets.push(when);
      if (duration === undefined) start.call(this, when, offset);
      else start.call(this, when, offset, duration);
    };
    AudioContext.prototype.getOutputTimestamp = function () {
      const start = window.learningOnsets[0];
      const beat = 60 / 112;
      window.learningRenderBeat = start === undefined ? 0 : (this.currentTime - start) / beat;
      const limit = start === undefined ? 0 : start + window.learningOutputBeat * beat;
      return { contextTime: Math.max(0, Math.min(this.currentTime - 0.1, limit)), performanceTime: performance.now() };
    };
  });
}

test('plays at 112 BPM, follows the audible beat in code and notation, and stops', async ({ page }) => {
  await observeOutput(page);
  await controlOutputClock(page);
  const editor = await gotoLearningEditor(page);
  const staff = editor.getByRole('group', { name: /^(Staff Band|Notenband)$/ });
  const noteheads = staff.getByRole('group', { name: /^(Measure|Takt) 1:/ }).locator('.staff-band-notehead');
  const sounding = editor.locator('.learning-code-sounding').filter({ hasText: /^[ce]4$/ });
  await expectSilentOutput(page, 100);
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => page.evaluate(() => window.learningOnsets.length)).toBeGreaterThan(1);
  const [first, second] = await page.evaluate(() => window.learningOnsets);
  expect(second - first).toBeCloseTo(60 / 112, 3);
  await expect.poll(() => page.evaluate(() => window.learningRenderBeat)).toBeGreaterThan(1.05);
  await expect(sounding).toHaveText('c4');
  await expect(sounding).toHaveCSS('outline-color', 'rgb(244, 196, 48)');
  await expect(noteheads.nth(0)).toHaveAttribute('data-sounding', '');
  await page.evaluate(() => { window.learningOutputBeat = 1.05; });
  await expect(sounding).toHaveText('e4');
  await expect(noteheads.nth(1)).toHaveAttribute('data-sounding', '');
  await expect.poll(() => outputPitch(page)).toBeGreaterThan(0);

  await editor.getByRole('button', { name: /^(Stop|Stopp)$/ }).click();
  await expect(editor.locator('.learning-code-sounding')).toHaveCount(0);
  await expect(noteheads.nth(1)).not.toHaveAttribute('data-sounding');
  await expectSilentOutput(page, 150);
});

test('types every phone symbol without blurring and undoes the last edit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await source.focus();
  await source.press('Control+End');
  await source.press('Enter');
  const symbols = editor.getByRole('toolbar', { name: /symbols|symbole/i });
  for (const symbol of ['"', '(', ')', '.', '<', '>', '~', '*', '[', ']', ',', '$:']) {
    const key = symbols.getByRole('button', { name: symbol, exact: true });
    await expect(key).toBeVisible({ timeout: 1000 });
    const bounds = (await key.boundingBox())!;
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    await key.click();
    await expect(source).toBeFocused();
  }
  await expect(source).toContainText('"().<>~*[],$:');
  await editor.getByRole('button', { name: /^(Undo|Rückgängig)$/ }).click();
  await expect(source).not.toContainText('"().<>~*[],$:');
});

test('keeps phone blocks reachable above the symbols while typing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await source.focus();
  const symbols = editor.getByRole('toolbar', { name: /symbols|symbole/i });
  const palette = editor.getByRole('toolbar', { name: /^(Blocks|Blöcke)$/ });
  await expect(symbols).toBeVisible();
  await expect(palette).toBeVisible();
  const symbolBox = (await symbols.boundingBox())!;
  const paletteBox = (await palette.boundingBox())!;
  expect(paletteBox.y + paletteBox.height).toBeLessThanOrEqual(symbolBox.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  for (const patch of await palette.getByRole('button').all()) {
    const box = (await patch.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  const drum = palette.getByRole('button', { name: /^(Drum|Trommel)$/ });
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await drum.tap();
  else await drum.click();
  await expect(source).toContainText('$: s("bd ~ sd ~, hh*8")');
  await expect(source).toBeFocused();
  await expect(symbols).toBeVisible();
});

test('keeps edited code on this device and copies the portable version', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const unexpectedRequests: string[] = [];
  const origin = new URL(page.url()).origin;
  const observeRequest = (request: Request) => {
    const url = new URL(request.url());
    if (!/^https?:$/.test(url.protocol)) return;
    // Opening Code can finish fetching the default sound maps during an edit.
    if (request.method() === 'GET' && url.origin === origin && url.pathname.startsWith('/sounds/')) return;
    unexpectedRequests.push(`${request.method()} ${request.url()}`);
  };
  page.on('request', observeRequest);
  const code = `setcpm(112/4)\n\n${startMelody.replace('c4 e4', 'd4 e4')}`;
  await source.press('Control+a');
  await page.keyboard.insertText(code);
  await expect(editor.getByRole('group', { name: /^(Measure|Takt) 1: D4 / })).toBeVisible();
  page.off('request', observeRequest);
  await page.reload();
  await openLearningEditor(page);
  await expect(source).toContainText(code.split('\n').at(-1)!);

  await page.evaluate(() => {
    const clipboard = document.createElement('textarea');
    clipboard.setAttribute('aria-label', 'Paste copied code');
    document.body.append(clipboard);
  });
  await source.press('Control+a');
  page.on('request', observeRequest);
  await source.press('Control+c');
  const clipboard = page.getByRole('textbox', { name: 'Paste copied code' });
  await clipboard.press('Control+v');
  expect((await clipboard.inputValue()).trimEnd()).toBe(code.replace('._staff(', '._pianoroll('));
  expect(unexpectedRequests).toEqual([]);
});

test('switches to an edited note at the next measure and keeps it playing through an invalid edit', async ({ page }) => {
  await observeOutput(page);
  await controlOutputClock(page);
  const editor = await gotoLearningEditor(page);
  const staff = editor.getByRole('group', { name: /^(Staff Band|Notenband)$/ });
  const source = editor.getByRole('textbox');
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  const first = staff.getByRole('group', { name: /^(Measure|Takt) 1:/ });
  await expect(first.locator('[data-sounding]')).toHaveCount(1);
  const changed = startMelody.replace('[g4 f4', '[a4 f4');
  await source.press('Control+a');
  await page.keyboard.insertText(`setcpm(112/4)\n\n${changed}`);

  await expect.poll(() => page.evaluate(() => window.learningOnsets.length)).toBeGreaterThan(2);
  await expect(first.locator('.staff-band-notehead').first()).toHaveAttribute('data-sounding', '');
  await source.press('Control+a');
  await page.keyboard.insertText(`setcpm(112/4)\n\n${changed.replace('"marimba"', '"marimba')}`);
  await expect.poll(() => outputPitch(page, -48), { intervals: [25], timeout: 3500 }).toBeCloseTo(440, -1);
  await page.evaluate(() => { window.learningOutputBeat = 4.05; });
  const next = staff.getByRole('group', { name: /^(Measure|Takt) 2: A4 / });
  await expect(next.locator('.staff-band-notehead').first()).toHaveAttribute('data-sounding', '');
  await expect(editor.getByRole('button', { name: /^(Stop|Stopp)$/ })).toBeVisible();
});

test('places a Loom punch card inline when the code asks for a piano roll', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText(`setcpm(112/4)\n\n${startMelody}._pianoroll()`);
  await expect(editor.getByRole('group', { name: /^(Staff Band|Notenband)$/ })).toBeVisible();
  const card = editor.getByRole('img', { name: /^(Piano roll|Klavierrolle)$/ });
  await expect(card).toBeVisible();
  await expect(card.locator('.learning-punch-hole')).toHaveCount(8);
});

test('wraps whole tokens on the phone and uses the active Loom scheme', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const frame = editor.locator('.learning-editor-frame');
  const dark = await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);
  await expect(frame).toHaveCSS('background-color', dark ? 'rgb(12, 15, 38)' : 'rgb(27, 33, 82)');
  await expect(source).toHaveCSS('font-size', '16px');
  await source.press('Control+a');
  const notes = 'c4 d4 e4 f4 g4 a4 b4 c5 '.repeat(5).trim();
  await page.keyboard.insertText(`$: note("${notes}").s("marimba")`);
  await expect(source).toContainText(notes);
  const layout = await source.locator('.cm-line').first().evaluate(line => {
    const text = line.textContent ?? '';
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    const fragments: { node: Node; from: number; to: number }[] = [];
    let offset = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const end = offset + (node.textContent?.length ?? 0);
      fragments.push({ node, from: offset, to: end });
      offset = end;
    }

    const rows = new Set<number>();
    let split = 0;
    const notes = [...text.matchAll(/[a-g][45]/g)];
    for (const match of notes) {
      const first = fragments.find(({ from, to }) => from <= match.index && match.index < to)!;
      const end = match.index + match[0].length;
      const last = fragments.find(({ from, to }) => from < end && end <= to)!;
      const range = document.createRange();
      range.setStart(first.node, match.index - first.from);
      range.setEnd(last.node, end - last.from);
      const noteRows = new Set([...range.getClientRects()].filter(rect => rect.width > 0).map(rect => rect.top));
      if (noteRows.size !== 1) split++;
      for (const row of noteRows) rows.add(row);
    }
    return {
      notes: notes.length, rows: rows.size, split, pageWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth,
    };
  });
  expect(layout.notes).toBe(40);
  expect(layout.rows).toBeGreaterThan(1);
  expect(layout.split).toBe(0);
  expect(layout.pageWidth).toBe(layout.viewportWidth);
  expect(await frame.evaluate(element => element.scrollWidth)).toBe(await frame.evaluate(element => element.clientWidth));
  for (const name of [/^(Play|Abspielen)$/, /^(Undo|Rückgängig)$/]) {
    const bounds = (await editor.getByRole('button', { name }).boundingBox())!;
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
  }
});

test('keeps the Staff Band still in reduced motion while the sounding knot changes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await controlOutputClock(page);
  const editor = await gotoLearningEditor(page);
  const measure = editor.getByRole('group', { name: /^(Measure|Takt) 1:/ });
  const notes = measure.locator('.staff-band-notehead');
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect(notes.nth(0)).toHaveAttribute('data-sounding', '');
  const firstPosition = (await measure.boundingBox())!.x;
  await page.evaluate(() => { window.learningOutputBeat = 1.05; });
  await expect(notes.nth(1)).toHaveAttribute('data-sounding', '');
  expect((await measure.boundingBox())!.x).toBeCloseTo(firstPosition, 2);
});
