import { expect, test } from '@playwright/test';
import { gotoInstrumentDemo } from './navigation';

const codeKey = 'scoreweave.learning-editor.code';
const existing = 'setcpm(100/4)\n\n$: note("c4")';

test('Open in code adds the Drum Loop lines after the existing code, off lines stay off', async ({ page }) => {
  await page.addInitScript(([key, code]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, code);
  }, [codeKey, existing]);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const choosingFile = page.waitForEvent('filechooser');
  await drums.getByRole('button', { name: 'Import', exact: true }).press('Enter');
  await (await choosingFile).setFiles({
    name: 'drums.txt', mimeType: 'text/plain', buffer: Buffer.from('$: s("bd*4")\n_$: s("~ sd")'),
  });
  await drums.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Enter');
  await expect(drums.getByRole('group', { name: 'Kept beats' }).getByRole('button', { name: 'Cat' })).toBeVisible();
  await drums.getByRole('button', { name: 'Open in code', exact: true }).click();

  const editor = page.getByRole('region', { name: 'Code', exact: true });
  const text = editor.getByRole('textbox', { name: /strudel[ -]code/i });
  await expect(text).toBeVisible();
  await expect(drums).toBeHidden();
  const saved = await page.evaluate(key => localStorage.getItem(key), codeKey);
  expect(saved).toBe(`${existing}\n\n$: s("bd*4")\n_$: s("~ sd")\n_$: s("~")\n_$: s("~")`);
  await expect(text).toContainText('$: note("c4")');
  await expect(text).toContainText('_$: s("~ sd")');
  await editor.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(editor.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
});

test('Open in code on a fresh editor adds the lines after the starter code', async ({ page }) => {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  await drums.getByRole('button', { name: 'Open in code', exact: true }).click();
  const saved = await page.evaluate(key => localStorage.getItem(key), codeKey);
  expect(saved!.endsWith('\n\n$: s("bd*4")')).toBe(true);
  expect(saved!.startsWith('setcpm(112/4)')).toBe(true);
});
