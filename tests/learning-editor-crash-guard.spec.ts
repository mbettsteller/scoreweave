import { expect, test } from '@playwright/test';
import { gotoLearningEditor } from './navigation';

const evaluatingKey = 'scoreweave.learning-editor.evaluating';
const recoveryNotice = /code stopped the page last time|code hat die seite beim letzten mal angehalten/i;

test('leaves interrupted code unrun until Play, including while editing', async ({ page }) => {
  const interrupted = 'globalThis.__scoreweaveTestRan = true\n$: note("a4").s("sine")';
  await page.addInitScript(({ evaluatingKey, interrupted }) => {
    localStorage.setItem('scoreweave.learning-editor.code', interrupted);
    localStorage.setItem(evaluatingKey, 'interrupted');
  }, { evaluatingKey, interrupted });

  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await expect(source.locator('.cm-line').first()).toHaveText(interrupted.split('\n')[0]);
  const notice = editor.getByRole('status').filter({ hasText: recoveryNotice });
  await expect(notice).toBeVisible();

  await source.press('Control+a');
  await page.keyboard.insertText(`globalThis.__scoreweaveTestRan = localStorage.getItem('${evaluatingKey}')
$: note("a4").s("sine")`);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('scoreweave.learning-editor.code'))).toContain('localStorage.getItem');
  await expect(notice).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(globalThis, '__scoreweaveTestRan'))).toBeUndefined();

  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => page.evaluate(() => Reflect.get(globalThis, '__scoreweaveTestRan'))).toEqual(expect.any(String));
  await expect(notice).toBeHidden();
  expect(await page.evaluate(key => localStorage.getItem(key), evaluatingKey)).toBeNull();
});

test('saves imported source and sets the mark before evaluating it', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = `globalThis.__scoreweaveLinkMark = localStorage.getItem('${evaluatingKey}')
globalThis.__scoreweaveLinkCode = localStorage.getItem('scoreweave.learning-editor.code')
$: note("a4").s("sine")`;
  const link = `https://strudel.cc/#${encodeURIComponent(Buffer.from(source, 'utf8').toString('base64'))}`;
  await editor.getByRole('textbox').evaluate((element, payload) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', payload);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, link);

  await expect.poll(() => page.evaluate(() => Reflect.get(globalThis, '__scoreweaveLinkCode'))).toBe(source);
  expect(await page.evaluate(() => Reflect.get(globalThis, '__scoreweaveLinkMark'))).toEqual(expect.any(String));
  expect(await page.evaluate(key => localStorage.getItem(key), evaluatingKey)).toBeNull();
});

test('opens a saved endless loop in recovery without running it', async ({ page }) => {
  const interrupted = 'while(true){}';
  await page.addInitScript(({ evaluatingKey, interrupted }) => {
    localStorage.setItem('scoreweave.learning-editor.code', interrupted);
    localStorage.setItem(evaluatingKey, 'interrupted');
  }, { evaluatingKey, interrupted });

  const editor = await gotoLearningEditor(page);
  await expect(editor.getByRole('textbox').locator('.cm-line')).toHaveText(interrupted);
  await expect(editor.getByRole('status').filter({ hasText: recoveryNotice })).toBeVisible();
  await expect(editor.getByRole('button', { name: /^(Play|Abspielen)$/ })).toBeEnabled();
});
