import { expect, test, type Locator, type Page } from '@playwright/test';
import { observeOutput, outputPitch } from './web-audio';

async function openCode(page: Page, code: string) {
  await page.goto('/');
  await page.getByRole('navigation', { name: /activities|aktivitäten/i })
    .getByRole('button', { name: 'Code', exact: true }).click();
  const editor = page.getByRole('region', { name: 'Code', exact: true });
  const source = editor.getByRole('textbox', { name: /strudel[ -]code/i });
  await source.press('Control+a');
  await page.keyboard.insertText(code);
  await editor.getByRole('heading', { name: 'Code', exact: true }).click();
  return { editor, source };
}

async function tapCode(page: Page, line: Locator, from: number, to: number) {
  await line.scrollIntoViewIfNeeded();
  const rect = await line.evaluate((element, { from, to }) => {
    const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const selection = document.createRange();
    let offset = 0;
    for (let node = text.nextNode(); node; node = text.nextNode()) {
      const end = offset + node.textContent!.length;
      if (from >= offset && from < end) selection.setStart(node, from - offset);
      if (to > offset && to <= end) {
        selection.setEnd(node, to - offset);
        const box = selection.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      }
      offset = end;
    }
    throw new Error('Code text was not found');
  }, { from, to });
  if ((page.viewportSize()?.width ?? 0) <= 680) await page.touchscreen.tap(rect.x, rect.y);
  else await page.mouse.click(rect.x, rect.y);
}

test('learning-editor a number tap opens the repeat slider under its line and edits only the number', async ({ page }) => {
  const code = '$: s("bd ~ sd ~, hh*8")';
  const { editor, source } = await openCode(page, code);
  const line = source.locator('.cm-line').first();
  const digit = code.indexOf('*8') + 1;
  await tapCode(page, line, digit, digit + 1);

  const slider = editor.getByRole('slider', { name: /^(Repeat|Wiederholung)$/ });
  await expect(slider).toBeInViewport();
  await expect(source).not.toBeFocused();
  await expect(slider).toHaveAttribute('min', '1');
  await expect(slider).toHaveAttribute('max', '16');
  await expect(slider).toHaveValue('8');
  await expect(line).toBeInViewport();
  const codeBox = (await line.boundingBox())!;
  expect(codeBox.y + codeBox.height).toBeLessThan((await slider.boundingBox())!.y);
  await slider.press('End');
  await expect(line).toHaveText('$: s("bd ~ sd ~, hh*16")');
  await expect(slider).toHaveValue('16');

  await editor.getByRole('button', { name: /^(Undo|Rückgängig)$/ }).click();
  await expect(line).toHaveText(code);
});

test('learning-editor a number in a block opens the control range without changing a typed value', async ({ page }) => {
  const code = '$: note("c4").gain(1.4).room(0.5)';
  const { editor, source } = await openCode(page, code);
  const line = source.locator('.cm-line').first();
  const chip = editor.getByRole('button', { name: /^(Melody, line|Melodie, Zeile) 1$/ });

  await chip.click();
  await editor.getByRole('button', { name: /^(Volume|Lautstärke) \(gain\) 1\.4$/ }).click();
  const gain = editor.getByRole('slider', { name: /^(Volume|Lautstärke) \(gain\)$/ });
  await expect(gain).toBeVisible();
  await expect(gain).toHaveAttribute('min', '0');
  await expect(gain).toHaveAttribute('max', '1');
  await expect(gain).toHaveAttribute('step', '0.05');
  await expect(gain).toHaveAttribute('aria-valuetext', '1.4');
  await expect(line).toHaveText(code);
  await gain.press('Home');
  await expect(line).toHaveText(code.replace('1.4', '0'));
  await gain.press('Escape');
  await expect(gain).toHaveCount(0);

  const palette = editor.getByRole('toolbar', { name: /^(Blocks|Blöcke)$/ });
  await palette.getByRole('button', { name: /^(Effect|Effekt)$/ }).click();
  const room = editor.getByRole('slider', { name: /^(Reverb|Hall) \(room\)$/ });
  await expect(room).toBeVisible();
  await expect(room).toHaveAttribute('min', '0');
  await expect(room).toHaveAttribute('max', '1');
  await expect(room).toHaveValue('0.5');
  await room.press('ArrowRight');
  await expect(line).toHaveText('$: note("c4").gain(0).room(0.55)');
});

test('learning-editor the phone symbol bar offers a slider at a number and skips note names', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 680, 'The symbol bar is available on phones.');
  const code = '$: note("c4").gain(0.5)';
  const { editor, source } = await openCode(page, code);
  const line = source.locator('.cm-line').first();
  await source.focus();
  const noteDigit = code.indexOf('c4') + 1;
  await tapCode(page, line, noteDigit, noteDigit + 1);
  await expect(source).toBeFocused();
  await expect(editor.getByRole('slider')).toHaveCount(0);

  const symbols = editor.getByRole('toolbar', { name: /symbols|symbole/i });
  const button = symbols.getByRole('button', { name: /^(Slider|Schieberegler)$/ });
  await expect(button).toBeHidden();
  await source.press('End');
  await source.press('ArrowLeft');
  await source.press('ArrowLeft');
  await expect(button).toBeVisible();
  await button.tap();
  await expect(source).not.toBeFocused();
  await expect(editor.getByRole('slider', { name: /^(Volume|Lautstärke) \(gain\)$/ })).toHaveValue('0.5');
  await expect(source.locator('.cm-line').first()).toHaveText(code);
  await expect(editor.getByRole('button', { name: /^(Drum, line|Trommel, Zeile) 2$/ })).toHaveCount(0);
});

test('learning-editor a drag updates the repeat count live and one Undo restores it', async ({ page }) => {
  const code = '$: s("hh*8")';
  const { editor, source } = await openCode(page, code);
  const line = source.locator('.cm-line').first();
  const digit = code.indexOf('*8') + 1;
  await tapCode(page, line, digit, digit + 1);
  const slider = editor.getByRole('slider', { name: /^(Repeat|Wiederholung)$/ });
  await expect(slider).toBeVisible();
  const { x, y, width, height } = (await slider.boundingBox())!;
  const center = y + height / 2;

  await page.mouse.move(x + width * 0.47, center);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.25, center, { steps: 4 });
  await expect(line).not.toHaveText(code);
  const intermediate = await line.textContent();
  // A slow drag should still be one undoable edit.
  await page.waitForTimeout(600);
  await page.mouse.move(x + width * 0.85, center, { steps: 4 });
  await expect(line).not.toHaveText(intermediate!);
  await page.mouse.up();
  await editor.getByRole('button', { name: /^(Undo|Rückgängig)$/ }).click();
  await expect(line).toHaveText(code);
});

test('learning-editor a slider edit is audible during playback and Undo restores the previous pitch', async ({ page }) => {
  await observeOutput(page);
  const code = '$: note("a3").s("sine").transpose(-2)';
  const { editor, source } = await openCode(page, code);
  const line = source.locator('.cm-line').first();
  const play = editor.getByRole('button', { name: /^(Play|Abspielen)$/ });
  await play.click();
  const listen = () => expect.poll(() => outputPitch(page), { timeout: 6500 });
  await listen().toBeCloseTo(196, -1);

  const digit = code.indexOf('-2') + 1;
  await tapCode(page, line, digit, digit + 1);
  const slider = editor.getByRole('slider', { name: 'transpose' });
  await expect(slider).toHaveAttribute('min', '-12');
  await expect(slider).toHaveAttribute('max', '12');
  await slider.press('End');
  await expect(line).toHaveText(code.replace('-2', '12'));
  await listen().toBeCloseTo(440, -1);

  await editor.getByRole('button', { name: /^(Undo|Rückgängig)$/ }).click();
  await expect(line).toHaveText(code);
  await listen().toBeCloseTo(196, -1);
  await editor.getByRole('button', { name: /^(Stop|Stopp)$/ }).click();
});

test('learning-editor a raw Code block offers separate sliders for numbers in an expression', async ({ page }) => {
  const code = 'setcpm(112 / 4) // Keep this tempo expression';
  const { editor, source } = await openCode(page, code);
  const line = source.locator('.cm-line').first();
  const chip = /^(Code, line|Code, Zeile) 1$/;
  await editor.getByRole('button', { name: chip }).click();
  const block = editor.getByRole('region', { name: chip });
  await expect(block.locator('pre')).toHaveText(code);
  await block.getByRole('button', { name: /^(Number|Zahl) 4$/ }).click();
  const slider = editor.getByRole('slider', { name: /^(Number|Zahl)$/ });
  await expect(slider).toHaveAttribute('min', '0');
  await expect(slider).toHaveAttribute('max', '8');
  await slider.press('End');
  await expect(line).toHaveText('setcpm(112 / 8) // Keep this tempo expression');
});

test('learning-editor an edit to a signed number preserves comments around the digits', async ({ page }) => {
  const code = '$: note("c4").transpose(- /* semitones */ 2)';
  const { editor, source } = await openCode(page, code);
  const line = source.locator('.cm-line').first();
  const digit = code.lastIndexOf('2');
  await tapCode(page, line, digit, digit + 1);
  const slider = editor.getByRole('slider', { name: 'transpose' });
  await slider.press('ArrowLeft');
  await expect(line).toHaveText('$: note("c4").transpose(- /* semitones */ 3)');
  await slider.press('End');
  await expect(line).toHaveText('$: note("c4").transpose( /* semitones */ 12)');
});
