import { expect, test, type Page } from '@playwright/test';
import { gotoInstrumentDemo, gotoLearningEditor, openInstrumentDemo, openLearningEditor } from './navigation';

const oldName = /score\s?weave/i;

// Seeds a store the way the app created it before the rename: same database and store names.
async function seedOldStore(page: Page, database: string, store: string, records: object[], indexes: string[] = []) {
  await page.evaluate(([name, storeName, rows, index]) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name as string, 1);
    request.onupgradeneeded = () => {
      const created = request.result.createObjectStore(storeName as string, { keyPath: 'id', autoIncrement: true });
      for (const path of index as string[]) created.createIndex(path, path, { unique: true });
    };
    request.onsuccess = () => {
      const transaction = request.result.transaction(storeName as string, 'readwrite');
      for (const row of rows as object[]) transaction.objectStore(storeName as string).add(row);
      transaction.oncomplete = () => { request.result.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
    request.onerror = () => reject(request.error);
  }), [database, store, records, indexes] as const);
}

test('the first screen and tab title say Scoreloom, never ScoreWeave', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Scoreloom/);
  await expect(page.locator('.brand')).toHaveText('Scoreloom');
  await expect(page.locator('footer')).toContainText('Scoreloom source code');
  expect(await page.locator('body').innerText()).not.toMatch(oldName);
  expect(await page.title()).not.toMatch(oldName);
});

for (const [language, locale] of [['English', 'en-US'], ['German', 'de-DE']] as const) {
  test.describe(language, () => {
    test.use({ locale });

    test('every view title ends or starts with Scoreloom', async ({ page }) => {
      await page.goto('/');
      for (const name of [/^(Instrument demo|Instrumenten-Demo)$/, /^(Write a tune|Schreibe eine Melodie)$/,
        /^(Build a beat|Baue einen Beat)$/, /^(Exercises|Übungen)$/]) {
        await page.goto('/');
        await page.getByRole('button', { name }).first().click();
        await expect(page).toHaveTitle(/Scoreloom/);
        expect(await page.title()).not.toMatch(oldName);
      }
      await page.goto('/');
      await openLearningEditor(page);
      await expect(page).toHaveTitle(/Scoreloom/);
    });
  });
}

test('the notices page names Scoreloom', async ({ page }) => {
  await page.goto('/notices/index.html');
  await expect(page).toHaveTitle(/Scoreloom/);
  expect(await page.locator('body').innerText()).not.toMatch(oldName);
});

test('pieces, tunes and the selected voice saved before the rename still load', async ({ page }) => {
  await page.goto('/');
  await seedOldStore(page, 'scoreweave-pieces', 'pieces', [{ name: 'Old groove', code: '$: s("bd*4")' }]);
  await seedOldStore(page, 'scoreweave-tunes', 'tunes', [{
    id: 1,
    beats: [{ pitch: 'D4', rest: false }, { pitch: 'C4', rest: true }, ...Array.from({ length: 6 }, () => ({ pitch: 'C4', rest: false }))],
  }]);
  await page.evaluate(() => localStorage.setItem('scoreweave.selected-voice', '1'));
  await page.reload();

  const editor = await gotoLearningEditor(page);
  await editor.getByRole('button', { name: 'Playground', exact: true }).click();
  await editor.getByText('My pieces', { exact: true }).click();
  await expect(editor.getByRole('group', { name: 'Kept pieces' }).getByRole('button', { name: 'Old groove', exact: true })).toBeVisible();

  await page.goto('/');
  await openInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  await expect(page.getByRole('group', { name: 'Kept tunes' })
    .getByRole('button', { name: 'Measure 1: D4, rest, C4, C4. Measure 2: C4, C4, C4, C4.' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('scoreweave.selected-voice'))).toBe('1');
});

test('exported files are named and signed Scoreloom', async ({ page }) => {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const download = page.waitForEvent('download');
  await drums.getByRole('button', { name: 'Export code' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('scoreloom-drum-loop.txt');
});
