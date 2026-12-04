import { expect, test, type Page } from '@playwright/test';
import { hash2code } from '@strudel/core';
import { openLearningEditor } from './navigation';

async function writeCode(page: Page, code: string) {
  const editor = page.getByRole('region', { name: 'Code', exact: true });
  await editor.getByRole('textbox').press('Control+a');
  await page.keyboard.insertText(code);
  return editor;
}

// The button only builds an address and opens it; the test records that call and never loads strudel.cc.
async function openedAddress(page: Page, code: string) {
  await page.addInitScript(() => {
    (window as unknown as { opened: unknown[] }).opened = [];
    window.open = (...args: unknown[]) => { (window as unknown as { opened: unknown[] }).opened.push(args); return null; };
  });
  await page.goto('/');
  const editor = await openLearningEditor(page);
  await editor.getByRole('textbox').click();
  await writeCode(page, code);
  await editor.getByRole('button', { name: 'Open on strudel.cc', exact: true }).click();
  const opened = await page.evaluate(() => (window as unknown as { opened: unknown[][] }).opened);
  return { editor, opened };
}

test.describe('Open on strudel.cc', () => {
  test('opens the strudel.cc address that carries the code, voices as piano, and notes it', async ({ page }) => {
    const { editor, opened } = await openedAddress(page, 'setcpm(120)\n$: note("g4").s("my_voice")');
    expect(opened).toHaveLength(1);
    const url = new URL(opened[0][0] as string);
    expect(url.origin).toBe('https://strudel.cc');
    expect(hash2code(url.hash.slice(1))).toBe('setcpm(120)\n$: note("g4").s("piano")');
    expect(String(opened[0][2])).toContain('noopener');
    await expect(editor.getByText(/own sounds do not play on strudel\.cc/)).toBeVisible();
  });

  test('plain code opens unchanged', async ({ page }) => {
    const { opened } = await openedAddress(page, '$: note("a4").s("sine")');
    expect(hash2code(new URL(opened[0][0] as string).hash.slice(1))).toBe('$: note("a4").s("sine")');
  });

  test('is Auf strudel.cc öffnen in German', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'de-DE', serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto('/#share=' + Buffer.from('$: s("bd")').toString('base64url'));
    await expect(page.getByRole('button', { name: 'Auf strudel.cc öffnen', exact: true })).toBeVisible();
    await context.close();
  });
});
