import { expect, test, type Locator } from '@playwright/test';
import { gotoLearningEditor } from './navigation';
import { observeOutput, outputPitch } from './web-audio';

function shareLink(code: string, host = 'strudel.cc') {
  const hash = encodeURIComponent(Buffer.from(code, 'utf8').toString('base64'));
  return `https://${host}/#${hash}`;
}

async function paste(source: Locator, text: string) {
  await source.focus();
  await source.evaluate((element, payload) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', payload);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, text);
}

async function code(source: Locator) {
  return (await source.locator('.cm-line').allTextContents()).join('\n');
}

test('pasting the shared drum and bass link loads its exact code', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const shared = `setCps(140/60/4)
$: s("sbd!4").trans(-2).duck("2:3:4").duckattack(.2).duckdepth(.8)

$bass: n(irand(10).sub(7).seg(16)).scale("c:minor").rib(46,1).distort("2.2:.3")
  .s("sawtooth").lpf(200).lpenv(slider(1.104,0,8)).lpq(12).orbit(2)._pianoroll()`;
  await paste(source, shareLink(shared));
  await expect.poll(() => code(source)).toBe(shared);
});

test('asks before replacing a draft and plays a link with the default prebake script', async ({ page }) => {
  await observeOutput(page);
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const draft = '$: note("c4").s("marimba")';
  await source.press('Control+a');
  await page.keyboard.insertText(draft);
  const shared = `// Prebake script
const ratchet = register('ratchet', (pat) => pat.sometimes(ply(2)))

$: note("a4").s("sine").ratchet()`;
  const link = shareLink(shared, 'cold.strudel.cc');
  const prompts: string[] = [];
  page.once('dialog', dialog => {
    prompts.push(dialog.type());
    void dialog.dismiss();
  });
  await paste(source, link);
  expect(prompts).toEqual(['confirm']);
  await expect.poll(() => code(source)).toBe(draft);
  page.once('dialog', dialog => { void dialog.accept(); });
  await paste(source, link);
  await expect.poll(() => code(source)).toBe(shared);
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => outputPitch(page)).toBeCloseTo(440, -1);
});

test('a short link displays a hint and leaves the code intact', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const before = await code(source);
  await paste(source, 'https://strudel.cc/?id=1234');
  await expect(editor.getByRole('status').filter({
    hasText: /copy the code from strudel\.cc|kopiere den code von strudel\.cc/i,
  })).toBeVisible();
  expect(await code(source)).toBe(before);
});
