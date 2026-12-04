import { expect, test, type Page } from '@playwright/test';
import { hash2code } from '@strudel/core';
import { gotoLearningEditor } from './navigation';

async function keepPiece(page: Page, code: string, name: string) {
  const editor = await gotoLearningEditor(page);
  await editor.getByRole('button', { name: 'Playground', exact: true }).click();
  const source = editor.getByRole('textbox', { name: 'Strudel code' });
  await source.click();
  await source.press('Control+a');
  await page.keyboard.insertText(code);
  await editor.getByText('My pieces', { exact: true }).click();
  await editor.getByRole('textbox', { name: 'Piece name' }).fill(name);
  await editor.getByRole('button', { name: 'Keep piece', exact: true }).click();
  await expect(editor.getByRole('button', { name, exact: true })).toBeVisible();
  return { editor, source };
}

test.describe('Share and strudel.cc from a kept piece', () => {
  test('Open on strudel.cc opens the kept code, not the editor code, voices as piano', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { opened: unknown[] }).opened = [];
      window.open = (...args: unknown[]) => { (window as unknown as { opened: unknown[] }).opened.push(args); return null; };
    });
    const { editor, source } = await keepPiece(page, '$: note("g4").s("my_voice")', 'Song');
    await source.click();
    await source.press('Control+a');
    await page.keyboard.insertText('$: s("hh*8")');
    await editor.getByRole('button', { name: 'Open Song on strudel.cc', exact: true }).click();
    const opened = await page.evaluate(() => (window as unknown as { opened: unknown[][] }).opened);
    expect(opened).toHaveLength(1);
    expect(hash2code(new URL(opened[0][0] as string).hash.slice(1))).toBe('$: note("g4").s("piano")');
    await expect(editor.locator('.learning-pieces-status')).toContainText('own sounds do not play on strudel.cc');
  });

  test('Share copies a link for the kept code', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'clipboard permissions are Chromium only');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const { editor } = await keepPiece(page, '$: note("a4").s("sine")', 'Tone');
    await editor.getByRole('button', { name: 'Share Tone', exact: true }).click();
    await expect(editor.locator('.learning-pieces-status')).toContainText('Link copied');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    const code = Buffer.from(new URL(link).hash.slice('#share='.length).split('&')[0], 'base64url').toString();
    expect(code).toBe('$: note("a4").s("sine")');
  });
});

test('on a small phone the message and the kept piece come into view above the activity bar', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const { editor } = await keepPiece(page, '$: note("a4").s("sine")', 'Tone');
  const bar = await page.locator('.learning-editor-dock').boundingBox();
  const status = await editor.locator('.learning-pieces-status').boundingBox();
  const row = await editor.getByRole('button', { name: 'Delete Tone' }).boundingBox();
  expect(status && bar && status.y + status.height).toBeLessThanOrEqual(bar!.y);
  expect(row && bar && row.y + row.height).toBeLessThanOrEqual(bar!.y);
});
