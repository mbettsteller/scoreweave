import { expect, test } from '@playwright/test';
import { gotoLearningEditor } from './navigation';

test('marks sounding code with the CSS requested by the pattern', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const textbox = editor.getByRole('textbox', { name: 'Strudel code' });
  await textbox.press('Control+a');
  await page.keyboard.insertText(`setcpm(120)\n$: note("c4 e4").s("sine").markcss('text-decoration: underline')._pianoroll()`);
  await expect(editor.getByRole('img', { name: 'Piano roll' })).toBeVisible();
  const play = editor.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeEnabled();
  await play.press('Space');
  await expect(editor.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await expect(editor.locator('.learning-code-sounding').first()).toHaveCSS('text-decoration-line', 'underline');
  await editor.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(editor.locator('.learning-code-sounding')).toHaveCount(0);
});
