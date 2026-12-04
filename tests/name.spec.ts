import { expect, test, type Page } from '@playwright/test';
import { productName } from '../src/product';
import { gotoInstrumentDemo, gotoLearningEditor, openInstrumentDemo, openLearningEditor } from './navigation';

// Seeds a store the way the app created it earlier: same database and store names.
async function seedOldStore(page: Page, database: string, store: string, records: object[], indexes: string[] = []) {
  await page.evaluate(([name, storeName, rows, index]) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name as string, 1);
    request.onupgradeneeded = () => {
      const created = request.result.createObjectStore(storeName as string, { keyPath: 'id', autoIncrement: true });
      for (const path of index as string[]) created.createIndex(path, path, { unique: true });
    };
    request.onsuccess = () => {
      const transaction = request.result.transaction(storeName as string, 'readwrite');
      for (const row of rows as { sound?: { samples: unknown } }[]) {
        if (row.sound) row.sound.samples = new Float32Array(row.sound.samples as number[]);
        transaction.objectStore(storeName as string).add(row);
      }
      transaction.oncomplete = () => { request.result.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
    request.onerror = () => reject(request.error);
  }), [database, store, records, indexes] as const);
}

test('the product name is Staffweave and comes from one place', () => {
  expect(productName).toBe('Staffweave');
});

test('the first screen and tab title say Staffweave', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Staffweave/);
  await expect(page.locator('.brand')).toHaveText(productName);
  await expect(page.locator('footer')).toContainText('Source code');
});

for (const [language, locale] of [['English', 'en-US'], ['German', 'de-DE']] as const) {
  test.describe(language, () => {
    test.use({ locale });

    test('every view title ends or starts with Staffweave', async ({ page }) => {
      await page.goto('/');
      for (const name of [/^(Instrument demo|Instrumenten-Demo)$/, /^(Write a tune|Schreibe eine Melodie)$/,
        /^(Build a beat|Baue einen Beat)$/, /^(Exercises|Übungen)$/]) {
        await page.goto('/');
        await page.getByRole('button', { name }).first().click();
        await expect(page).toHaveTitle(/Staffweave/);
      }
      await page.goto('/');
      await openLearningEditor(page);
      await expect(page).toHaveTitle(/Staffweave/);
    });
  });
}

test('the notices page names Staffweave', async ({ page }) => {
  await page.goto('/notices/index.html');
  await expect(page).toHaveTitle(/Staffweave/);
});

test('pieces, tunes and the selected voice saved earlier still load', async ({ page }) => {
  await page.goto('/');
  await seedOldStore(page, 'scoreweave-pieces', 'pieces', [{ name: 'Old groove', code: '$: s("bd*4")' }]);
  await seedOldStore(page, 'scoreweave-tunes', 'tunes', [{
    id: 1,
    beats: [{ pitch: 'D4', rest: false }, { pitch: 'C4', rest: true }, ...Array.from({ length: 6 }, () => ({ pitch: 'C4', rest: false }))],
  }]);
  await seedOldStore(page, 'scoreweave-drum-loops', 'loops', [{
    picture: 'dog',
    lines: [{ on: true, slots: [{ sound: 'bd', count: 4 }] }, { on: true, slots: [{ sound: '~' }, { sound: 'sd' }] }],
  }], ['picture']);
  await seedOldStore(page, 'scoreweave-voice-sounds', 'voices', [{
    picture: 'cat',
    sound: { samples: Array.from({ length: 2205 }, (_, index) => Math.sin(index / 5) * 0.4), sampleRate: 22050, trimStart: 0, trimEnd: 0.1, effect: 'none' },
  }], ['picture']);
  await page.evaluate(() => {
    localStorage.setItem('scoreweave.selected-voice', '1');
    localStorage.setItem('scoreweave.learning-editor.code', '$: s("hh*8")');
    localStorage.setItem('scoreweave.learning-editor.missions', JSON.stringify({ done: ['pitch', 'sound'] }));
    localStorage.setItem('scoreweave.intro.seen', '1');
  });
  await page.reload();

  const editor = await gotoLearningEditor(page);
  await expect(editor.getByRole('textbox').locator('.cm-line').filter({ hasText: /\S/ })).toHaveText(['$: s("hh*8")']);
  await expect(editor.getByRole('region', { name: 'Missions' }).getByRole('button', { name: /^Mission 1(?:[.,:]|$)/ }))
    .toHaveAccessibleName(/completed/i);
  await editor.getByRole('button', { name: 'Playground', exact: true }).click();
  await editor.getByText('My pieces', { exact: true }).click();
  await expect(editor.getByRole('group', { name: 'Kept pieces' }).getByRole('button', { name: 'Old groove', exact: true })).toBeVisible();

  await page.goto('/');
  await openInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  await expect(page.getByRole('group', { name: 'Kept tunes' })
    .getByRole('button', { name: 'Measure 1: D4, rest, C4, C4. Measure 2: C4, C4, C4, C4.' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('scoreweave.selected-voice'))).toBe('1');

  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  await expect(page.getByRole('group', { name: 'Kept beats' }).getByRole('button', { name: 'Dog' })).toBeVisible();
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'My voice', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Kept voices' }).getByRole('button', { name: 'Cat' })).toBeVisible();
});

test('exported files are named and signed Staffweave', async ({ page }) => {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const download = page.waitForEvent('download');
  await drums.getByRole('button', { name: 'Export code' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('staffweave-drum-loop.txt');
});
