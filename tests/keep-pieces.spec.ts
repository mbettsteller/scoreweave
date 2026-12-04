import { expect, test, type Locator, type Page } from '@playwright/test';
import { gotoLearningEditor } from './navigation';

async function code(source: Locator) {
  return (await source.locator('.cm-line').allTextContents()).join('\n');
}

async function write(source: Locator, text: string) {
  await source.click();
  await source.press('Control+a');
  await source.page().keyboard.insertText(text);
}

async function openPlayground(page: Page) {
  const editor = await gotoLearningEditor(page);
  await editor.getByRole('button', { name: 'Playground', exact: true }).click();
  await editor.getByText('My pieces', { exact: true }).click();
  return { editor, source: editor.getByRole('textbox', { name: 'Strudel code' }) };
}

test('keeps pieces under names, merges identical code and survives a reload', async ({ page }) => {
  const { editor, source } = await openPlayground(page);
  const kept = editor.getByRole('group', { name: 'Kept pieces' });
  await write(source, '$: s("bd*4")');
  await editor.getByRole('textbox', { name: 'Piece name' }).fill('Four on the floor');
  await editor.getByRole('button', { name: 'Keep piece', exact: true }).click();
  await expect(kept.getByRole('button', { name: 'Four on the floor', exact: true })).toBeVisible();

  await write(source, '$: s("hh*8")');
  await editor.getByRole('textbox', { name: 'Piece name' }).fill('Hats');
  await editor.getByRole('button', { name: 'Keep piece', exact: true }).click();
  await expect(kept.getByRole('button')).toHaveCount(2 * 5);

  // Identical code merges into the piece that already holds it.
  await editor.getByRole('textbox', { name: 'Piece name' }).fill('Hats again');
  await editor.getByRole('button', { name: 'Keep piece', exact: true }).click();
  await expect(kept.getByRole('button', { name: 'Hats again' })).toHaveCount(0);
  await expect(kept.getByRole('button', { name: 'Hats', exact: true })).toHaveCount(1);
  await expect(editor.getByRole('status').filter({ hasText: 'already kept as “Hats”' })).toBeVisible();

  await page.reload();
  await gotoLearningEditor(page);
  await editor.getByText('My pieces', { exact: true }).click();
  await expect(kept.getByRole('button', { name: 'Four on the floor', exact: true })).toBeVisible();
});

test('opens a kept piece without losing unsaved code: asks first', async ({ page }) => {
  const { editor, source } = await openPlayground(page);
  const kept = editor.getByRole('group', { name: 'Kept pieces' });
  await write(source, '$: s("bd*4")');
  await editor.getByRole('textbox', { name: 'Piece name' }).fill('Kick');
  await editor.getByRole('button', { name: 'Keep piece', exact: true }).click();

  // Saved code opens another piece without asking.
  await write(source, '$: s("hh*8")');
  await editor.getByRole('button', { name: 'Keep piece', exact: true }).click();
  const hats = kept.getByRole('button', { name: /^Piece \d+$/ });
  await expect(hats).toBeVisible();
  await kept.getByRole('button', { name: 'Kick', exact: true }).click();
  await expect.poll(() => code(source)).toBe('$: s("bd*4")');

  // Unsaved code: dismiss keeps it, accept replaces it.
  const draft = '$: s("sd*2")';
  await write(source, draft);
  const prompts: string[] = [];
  page.once('dialog', async dialog => { prompts.push(dialog.message()); await dialog.dismiss(); });
  await hats.click();
  expect(prompts).toEqual(['Opening this piece replaces the code you have not kept. Open it anyway?']);
  await expect.poll(() => code(source)).toBe(draft);
  page.once('dialog', dialog => void dialog.accept());
  await hats.click();
  await expect.poll(() => code(source)).toBe('$: s("hh*8")');
});

test('renames and deletes a kept piece', async ({ page }) => {
  const { editor, source } = await openPlayground(page);
  const kept = editor.getByRole('group', { name: 'Kept pieces' });
  await write(source, '$: s("bd*4")');
  await editor.getByRole('textbox', { name: 'Piece name' }).fill('Kick');
  await editor.getByRole('button', { name: 'Keep piece', exact: true }).click();

  page.once('dialog', dialog => void dialog.accept('Boom'));
  await kept.getByRole('button', { name: 'Rename Kick', exact: true }).click();
  await expect(kept.getByRole('button', { name: 'Boom', exact: true })).toBeVisible();
  await expect(kept.getByRole('button', { name: 'Kick', exact: true })).toHaveCount(0);

  page.once('dialog', dialog => void dialog.dismiss());
  await kept.getByRole('button', { name: 'Delete Boom', exact: true }).click();
  await expect(kept.getByRole('button', { name: 'Boom', exact: true })).toBeVisible();
  page.once('dialog', dialog => void dialog.accept());
  await kept.getByRole('button', { name: 'Delete Boom', exact: true }).click();
  await expect(kept.getByRole('button', { name: 'Boom', exact: true })).toHaveCount(0);
});

test('says plainly when 12 pieces are kept', async ({ page }) => {
  const { editor, source } = await openPlayground(page);
  const kept = editor.getByRole('group', { name: 'Kept pieces' });
  for (let n = 1; n <= 12; n++) {
    await write(source, `$: s("bd*${n}")`);
    await editor.getByRole('button', { name: 'Keep piece', exact: true }).click();
    await expect(kept.getByRole('button', { name: /^Piece \d+$/ })).toHaveCount(n);
  }
  await write(source, '$: s("bd*13")');
  await editor.getByRole('button', { name: 'Keep piece', exact: true }).click();
  await expect(editor.getByRole('status').filter({ hasText: '12 pieces are kept. Delete one to keep another.' })).toBeVisible();
  await expect(kept.getByRole('button', { name: /^Piece \d+$/ })).toHaveCount(12);
});

test('shows the piece texts in German', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'de-DE', storageState: (await import('./first-visit')).seenIntroState((await import('./first-visit')).appOrigin) });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('navigation', { name: /aktivitäten/i }).getByRole('button', { name: 'Code', exact: true }).click();
  const editor = page.getByRole('region', { name: 'Code', exact: true });
  await editor.getByText('Meine Stücke', { exact: true }).click();
  await editor.getByRole('button', { name: 'Stück merken', exact: true }).click();
  await expect(editor.getByRole('group', { name: 'Gemerkte Stücke' }).getByRole('button', { name: 'Stück 1', exact: true })).toBeVisible();
  await expect(editor.getByRole('textbox', { name: 'Name des Stücks' })).toBeVisible();
  await context.close();
});

test('Undo brings back the code that opening a kept piece replaced', async ({ page }) => {
  const { editor, source } = await openPlayground(page);
  const kept = editor.getByRole('group', { name: 'Kept pieces' });
  await write(source, '$: s("bd*4")');
  await editor.getByRole('textbox', { name: 'Piece name' }).fill('Kick');
  await editor.getByRole('button', { name: 'Keep piece', exact: true }).click();
  await write(source, '$: s("hh*8")');
  page.once('dialog', dialog => dialog.accept());
  await kept.getByRole('button', { name: 'Kick', exact: true }).click();
  await expect.poll(() => code(source)).toBe('$: s("bd*4")');
  await source.press('Control+z');
  await expect.poll(() => code(source)).toBe('$: s("hh*8")');
});

test('on a fresh phone page Keep piece sits in the editor header, in view, and keeps in one tap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const editor = await gotoLearningEditor(page);
  const keep = editor.getByRole('button', { name: 'Keep piece', exact: true });
  await expect(keep).toBeInViewport({ ratio: 1 });
  await keep.click();
  await expect(editor.getByRole('group', { name: 'Kept pieces' }).getByRole('button', { name: 'Piece 1', exact: true })).toBeVisible();
});
