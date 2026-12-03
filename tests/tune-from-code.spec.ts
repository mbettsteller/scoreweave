import { expect, test } from '@playwright/test';
import { openLearningEditor } from './navigation';

const codeKey = 'scoreweave.learning-editor.code';

async function openEditorWith(page: import('@playwright/test').Page, code: string) {
  await page.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [codeKey, code]);
  await page.goto('/');
  return openLearningEditor(page);
}

test('Open as Tune opens the melody line among other code and leaves the code as it is', async ({ page }) => {
  const code = 'setcpm(100/4)\n$: s("bd*4")\n$: note("<[c4 ~ c4 c4] [c4 c4 c4 c4]>").s("marimba")._staff()';
  const editor = await openEditorWith(page, code);
  await editor.getByRole('button', { name: 'Open as Tune', exact: true }).click();
  const tune = page.getByRole('region', { name: 'Write a tune' });
  await expect(tune).toBeVisible();
  await expect(editor).toBeHidden();
  await expect(tune.getByRole('switch', { name: 'Measure 1, beat 2, rest' })).not.toBeChecked();
  await expect(tune.getByRole('radio', { name: 'Marimba' })).toBeChecked();
  expect(await page.evaluate(key => localStorage.getItem(key), codeKey)).toBe(code);
});

test('Open as Tune saves what was typed just before and the code is there when the editor reopens', async ({ page }) => {
  const editor = await openEditorWith(page, '$: s("bd*4")');
  const text = editor.getByRole('textbox', { name: /strudel[ -]code/i });
  await text.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n$: note("<[c4 ~ c4 c4] [c4 c4 c4 c4]>").s("piano")');
  await editor.getByRole('button', { name: 'Open as Tune', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Write a tune' })).toBeVisible();
  const saved = await page.evaluate(key => localStorage.getItem(key), codeKey);
  expect(saved).toContain('$: s("bd*4")');
  expect(saved).toContain('.s("piano")');
});

test('Open as Tune with no fitting melody stays in the editor and says so', async ({ page }) => {
  const code = '$: s("bd")\n$: note("c4").s("piano")';
  const editor = await openEditorWith(page, code);
  await editor.getByRole('button', { name: 'Open as Tune', exact: true }).click();
  await expect(editor).toBeVisible();
  await expect(editor.getByRole('status').filter({ hasText: 'Line 2' })).toContainText('$: note("c4").s("piano")');
  expect(await page.evaluate(key => localStorage.getItem(key), codeKey)).toBe(code);
});
