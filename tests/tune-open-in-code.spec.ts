import { expect, test } from '@playwright/test';
import { gotoInstrumentDemo, openInstrumentDemo } from './navigation';
import { observeOutput } from './web-audio';

const codeKey = 'scoreweave.learning-editor.code';
const existing = 'setcpm(100/4)\n\n$: s("bd*4")';
const tuneLine = '$: note("<[c4 ~ c4 c4] [c4 c4 c4 c4]>").s("piano")._staff()';

test('Open in code adds the Tune lines after the existing code and keeps what was there', async ({ page }) => {
  await observeOutput(page);
  await page.addInitScript(([key, code]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, code);
  }, [codeKey, existing]);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  const tune = page.getByRole('region', { name: 'Write a tune' });
  await tune.getByRole('switch', { name: 'Measure 1, beat 2, C4' }).press('Space');
  await tune.getByRole('button', { name: 'Open in code', exact: true }).click();

  const editor = page.getByRole('region', { name: 'Code', exact: true });
  const text = editor.getByRole('textbox', { name: /strudel[ -]code/i });
  await expect(text).toBeVisible();
  await expect(tune).toBeHidden();
  const saved = await page.evaluate(key => localStorage.getItem(key), codeKey);
  expect(saved).toBe(`${existing}\n\n${tuneLine}`);
  await expect(text).toContainText('setcpm(100/4)');
  await expect(text).toContainText('$: s("bd*4")');
  await expect(text).toContainText(tuneLine);

  await editor.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(editor.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await expect(editor.locator('.learning-editor-diagnostic:not(:empty), #learning-editor-diagnostic:not(:empty)')).toHaveCount(0);
});

test('Open in code on a fresh editor and with a kept Drum Loop appends melody and drum lines', async ({ page }) => {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drumsView = page.getByRole('region', { name: 'Build a beat' });
  const choosingFile = page.waitForEvent('filechooser');
  await drumsView.getByRole('button', { name: 'Import', exact: true }).press('Enter');
  await (await choosingFile).setFiles({ name: 'drums.txt', mimeType: 'text/plain', buffer: Buffer.from('$: s("hh*2 ~ hh*2 ~")') });
  await drumsView.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Enter');
  await expect(drumsView.getByRole('group', { name: 'Kept beats' }).getByRole('button', { name: 'Cat' })).toBeVisible();
  await page.reload();
  await openInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  const tune = page.getByRole('region', { name: 'Write a tune' });
  await tune.getByRole('radiogroup', { name: 'Drums' }).getByRole('radio', { name: 'Cat' }).check();
  await tune.getByRole('button', { name: 'Open in code', exact: true }).click();
  const saved = await page.evaluate(key => localStorage.getItem(key), codeKey);
  expect(saved!.startsWith('setcpm(112/4)')).toBe(true);
  expect(saved).toContain('._staff()\n$: s("hh*2 ~ hh*2 ~")');
});
