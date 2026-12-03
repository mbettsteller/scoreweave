import { expect, test } from '@playwright/test';
import { pasteCode, shareLink } from './learning-editor-clipboard';
import { gotoLearningEditor, openLearningEditor } from './navigation';

const evaluatingKey = 'scoreweave.learning-editor.evaluating';
const recoveryNotice = /code stopped the page last time|code hat die seite beim letzten mal angehalten/i;

test('leaves interrupted code unrun until Play, including while editing', async ({ page }) => {
  const interrupted = 'globalThis.__scoreweaveTestRan = true\n$: note("a4").s("sine")';
  await page.addInitScript(({ evaluatingKey, interrupted }) => {
    localStorage.setItem('scoreweave.learning-editor.code', interrupted);
    sessionStorage.setItem(evaluatingKey, 'interrupted');
  }, { evaluatingKey, interrupted });

  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await expect(source.locator('.cm-line').first()).toHaveText(interrupted.split('\n')[0]);
  const notice = editor.getByRole('status').filter({ hasText: recoveryNotice });
  await expect(notice).toBeVisible();

  await source.press('Control+a');
  await page.keyboard.insertText(`globalThis.__scoreweaveTestRan = sessionStorage.getItem('${evaluatingKey}')
$: note("a4").s("sine")`);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('scoreweave.learning-editor.code'))).toContain('sessionStorage.getItem');
  await expect(notice).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(globalThis, '__scoreweaveTestRan'))).toBeUndefined();

  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => page.evaluate(() => Reflect.get(globalThis, '__scoreweaveTestRan'))).toEqual(expect.any(String));
  await expect(notice).toBeHidden();
  expect(await page.evaluate(key => sessionStorage.getItem(key), evaluatingKey)).toBeNull();
});

test('saves imported source and sets the mark before evaluating it', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = `globalThis.__scoreweaveLinkMark = sessionStorage.getItem('${evaluatingKey}')
globalThis.__scoreweaveLinkCode = localStorage.getItem('scoreweave.learning-editor.code')
$: note("a4").s("sine")`;
  await pasteCode(editor.getByRole('textbox'), shareLink(source));

  await expect.poll(() => page.evaluate(() => Reflect.get(globalThis, '__scoreweaveLinkCode'))).toBe(source);
  expect(await page.evaluate(() => Reflect.get(globalThis, '__scoreweaveLinkMark'))).toEqual(expect.any(String));
  expect(await page.evaluate(key => sessionStorage.getItem(key), evaluatingKey)).toBeNull();
});

test('opens a saved endless loop in recovery without running it', async ({ page }) => {
  const interrupted = 'while(true){}';
  await page.addInitScript(({ evaluatingKey, interrupted }) => {
    localStorage.setItem('scoreweave.learning-editor.code', interrupted);
    sessionStorage.setItem(evaluatingKey, 'interrupted');
  }, { evaluatingKey, interrupted });

  const editor = await gotoLearningEditor(page);
  await expect(editor.getByRole('textbox').locator('.cm-line')).toHaveText(interrupted);
  await expect(editor.getByRole('status').filter({ hasText: recoveryNotice })).toBeVisible();
  await expect(editor.getByRole('button', { name: /^(Play|Abspielen)$/ })).toBeEnabled();
});

test('reloads normally during sample loading and guards the learner continuation', async ({ page }) => {
  let releaseMap!: () => void;
  const held = new Promise<void>(resolve => { releaseMap = resolve; });
  await page.route(/\/sounds\/[^?#]+\.json(?:\?|$)/, route => route.fulfill({ json: {} }));
  await page.route('**/crash-guard-map.json', async route => {
    await held;
    if (!route.request().failure()) await route.fulfill({ json: {} }).catch(() => {});
  });

  const editor = await gotoLearningEditor(page);
  const mark = () => page.evaluate(key => sessionStorage.getItem(key), evaluatingKey);
  const source = `{
  await samples('/crash-guard-map.json')
  globalThis.__asyncCodeMark = sessionStorage.getItem('${evaluatingKey}')
}
$: note("a4").s("sine")`;
  try {
    const requested = page.waitForRequest('**/crash-guard-map.json');
    await pasteCode(editor.getByRole('textbox'), shareLink(source));
    await requested;
    expect(await mark()).toBeNull();

    await page.reload();
    const restarted = page.waitForRequest('**/crash-guard-map.json');
    await openLearningEditor(page);
    await expect(editor.getByRole('status').filter({ hasText: recoveryNotice })).toBeHidden();
    await restarted;
    expect(await mark()).toBeNull();
  } finally {
    releaseMap();
  }
  await expect.poll(() => page.evaluate(() => Reflect.get(globalThis, '__asyncCodeMark'))).toEqual(expect.any(String));
  await expect.poll(mark).toBeNull();
});

test('one tab keeps its recovery mark while another tab evaluates normally', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(key => sessionStorage.setItem(key, 'interrupted'), evaluatingKey);
  await page.reload();
  const first = await openLearningEditor(page);
  await expect(first.getByRole('status').filter({ hasText: recoveryNotice })).toBeVisible();
  const secondPage = await context.newPage();
  const second = await gotoLearningEditor(secondPage);
  await expect(second.getByRole('status').filter({ hasText: recoveryNotice })).toBeHidden();
  await expect(second.getByRole('group', { name: /Measure 1|Takt 1/ })).toBeVisible();
  expect(await page.evaluate(key => sessionStorage.getItem(key), evaluatingKey)).toBe('interrupted');
});

test('opening a new tab from the interrupted tab clears its inherited copy', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(key => sessionStorage.setItem(key, 'interrupted'), evaluatingKey);
  const popupOpened = page.waitForEvent('popup');
  await page.evaluate(() => { window.open(location.href); });
  const popup = await popupOpened;
  await popup.waitForLoadState();
  const mark = (tab: typeof page) => tab.evaluate(key => sessionStorage.getItem(key), evaluatingKey);
  expect(await mark(popup)).toBe('interrupted');

  const editor = await openLearningEditor(popup);
  await expect(editor.getByRole('status').filter({ hasText: recoveryNotice })).toBeHidden();
  await expect(editor.getByRole('group', { name: /Measure 1|Takt 1/ })).toBeVisible();
  expect(await mark(popup)).toBeNull();
  expect(await mark(page)).toBe('interrupted');
});

test('block suggestions preserve recovery and guard their own evaluations', async ({ page }) => {
  const marker = `sessionStorage.getItem('${evaluatingKey}')`;
  const source = `globalThis.__blockEvaluationMarks = [...(globalThis.__blockEvaluationMarks ?? []), ${marker}]
$: note("a4").s("sine")`;
  await page.addInitScript(({ evaluatingKey, source }) => {
    sessionStorage.setItem(evaluatingKey, 'interrupted');
    localStorage.setItem('scoreweave.learning-editor.code', source);
  }, { evaluatingKey, source });

  const editor = await gotoLearningEditor(page);
  const chip = editor.getByRole('button', { name: /^(Melody, line|Melodie, Zeile) 2$/ });
  await chip.click();
  const marks = () => page.evaluate(() => Reflect.get(globalThis, '__blockEvaluationMarks') ?? []);
  expect(await marks()).toEqual([]);
  await expect(editor.getByRole('status').filter({ hasText: recoveryNotice })).toBeVisible();

  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(async () => (await marks()).length).toBeGreaterThan(0);
  const before = (await marks()).length;
  await chip.click();
  await chip.click();
  const suggestions = editor.getByRole('region', { name: /^(Melody, line|Melodie, Zeile) 2$/ });
  await expect(suggestions.getByRole('article').first()).toBeVisible();
  expect((await marks()).length).toBeGreaterThan(before);
  expect((await marks()).every((value: unknown) => typeof value === 'string')).toBe(true);
});
