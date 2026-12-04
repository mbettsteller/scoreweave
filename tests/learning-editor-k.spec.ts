import { expect, test } from '@playwright/test';
import { gotoLearningEditor } from './navigation';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';

async function play(page: import('@playwright/test').Page, code: string) {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText(code);
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  return editor;
}

test('K() plays a graph as the sound source, here an octave above the note, and stops', async ({ page }) => {
  await observeOutput(page);
  const editor = await play(page, 'setcpm(60/4)\n\n$: note("a4").K(() => {\n  sine(sFreq.mul(2)).mul(sGate.adsr(0.01, 0.1, 0.8, 0.2)).out()\n})');
  await expect.poll(() => outputPitch(page), { timeout: 15_000 }).toBeGreaterThan(840);
  expect(await outputPitch(page)).toBeLessThan(920);
  await editor.getByRole('button', { name: /^(Stop|Stopp)$/ }).click();
  await expectSilentOutput(page, 1500);
});

test('K() with a pattern input and an echo keeps playing without errors', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text()); });
  await observeOutput(page);
  await play(page, 'setcpm(60/4)\n\n$: note("a3 e4").K(sine(sFreq / "1 2").mul(sGate.ad(0.01, 0.2)).add(x => x.delay(0.1).mul(0.4)).out())');
  await expect.poll(() => outputPitch(page), { timeout: 15_000 }).toBeGreaterThan(100);
  expect(problems.filter(text => /worklet|K\(\)|scoreweave-graph/i.test(text))).toEqual([]);
});
