import { expect, test } from '@playwright/test';
import { openLearningEditor } from './navigation';
import { readDrumLines } from '../src/drum-loop';

test('drum lines are read from mixed code; other code is not a candidate', () => {
  const code = 'setcpm(100/4)\n\n$: note("c4 e4").s("piano")\n$: s("bd*4")\n_$: s("~ sd")\n// a comment';
  const read = readDrumLines(code);
  expect(read.misfits).toEqual([]);
  expect(read.loop).toEqual([
    { on: true, slots: [{ sound: 'bd', count: 4 }] },
    { on: false, slots: [{ sound: '~' }, { sound: 'sd' }] },
    { on: false, slots: [{ sound: '~' }] },
    { on: false, slots: [{ sound: '~' }] },
  ]);
});

test('drum lines that do not fit are named with their line number', () => {
  const code = '$: s("bd*4")\n$: s("bd sd hh cp ~")\n$: s("bd").fast(2)\n$: s("bd*16")\n$: note("c4")';
  const read = readDrumLines(code);
  expect(read.loop?.[0]).toEqual({ on: true, slots: [{ sound: 'bd', count: 4 }] });
  expect(read.misfits).toEqual([
    { line: 2, text: '$: s("bd sd hh cp ~")' },
    { line: 3, text: '$: s("bd").fast(2)' },
    { line: 4, text: '$: s("bd*16")' },
  ]);
});

test('a fifth fitting drum line does not fit the four-line Drum Loop', () => {
  const code = Array.from({ length: 5 }, () => '$: s("bd")').join('\n');
  const read = readDrumLines(code);
  expect(read.loop).toHaveLength(4);
  expect(read.misfits).toEqual([{ line: 5, text: '$: s("bd")' }]);
});

test('code without any fitting drum line gives no loop', () => {
  expect(readDrumLines('$: note("c4")').loop).toBeUndefined();
  expect(readDrumLines('$: note("c4")').misfits).toEqual([]);
  expect(readDrumLines('$: s("bd").fast(2)').loop).toBeUndefined();
  expect(readDrumLines('$: s("bd").fast(2)').misfits).toHaveLength(1);
});

const codeKey = 'scoreweave.learning-editor.code';

async function openEditorWith(page: import('@playwright/test').Page, code: string) {
  await page.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [codeKey, code]);
  await page.goto('/');
  return openLearningEditor(page);
}

test('Open as Drum Loop opens the fitting lines, names the others and leaves the code as it is', async ({ page }) => {
  const code = 'setcpm(100/4)\n$: note("c4").s("piano")\n$: s("bd*4")\n_$: s("~ sd")\n$: s("hh").fast(2)';
  const editor = await openEditorWith(page, code);
  await editor.getByRole('button', { name: 'Open as Drum Loop', exact: true }).click();
  const drums = page.getByRole('region', { name: 'Build a beat' });
  await expect(drums).toBeVisible();
  await expect(editor).toBeHidden();
  await expect(drums.getByRole('status').filter({ hasText: 'Line 5' })).toContainText('$: s("hh").fast(2)');
  await expect(drums.getByText('$: s("bd*4")')).toBeVisible();
  await expect(drums.getByText('_$: s("~ sd")')).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), codeKey)).toBe(code);
});

test('Open as Drum Loop with no fitting line stays in the editor and says so', async ({ page }) => {
  const code = '$: note("c4").s("piano")\n$: s("bd").fast(2)';
  const editor = await openEditorWith(page, code);
  await editor.getByRole('button', { name: 'Open as Drum Loop', exact: true }).click();
  await expect(editor).toBeVisible();
  await expect(editor.getByRole('status').filter({ hasText: 'Line 2' })).toContainText('$: s("bd").fast(2)');
  expect(await page.evaluate(key => localStorage.getItem(key), codeKey)).toBe(code);
});

test('Open as Drum Loop on code without drum lines says there are none', async ({ page }) => {
  const editor = await openEditorWith(page, '$: note("c4").s("piano")');
  await editor.getByRole('button', { name: 'Open as Drum Loop', exact: true }).click();
  await expect(editor.getByRole('status').filter({ hasText: /no drum lines/i })).toBeVisible();
});
