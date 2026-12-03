import { expect, test } from '@playwright/test';
import { pasteCode, shareLink } from './learning-editor-clipboard';
import { gotoLearningEditor, openLearningEditor } from './navigation';

const codeKey = 'scoreweave.learning-editor.code';
const evaluatingKey = 'scoreweave.learning-editor.evaluating';
const recoveryNotice = /code stopped the page last time|code hat die seite beim letzten mal angehalten/i;

test('leaves interrupted code unrun until Play, including while editing', async ({ page }) => {
  const interrupted = 'globalThis.__scoreweaveTestRan = true\n$: note("a4").s("sine")';
  await page.addInitScript(({ evaluatingKey, interrupted }) => {
    localStorage.setItem('scoreweave.learning-editor.code', interrupted);
    localStorage.setItem(evaluatingKey, 'interrupted');
  }, { evaluatingKey, interrupted });

  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await expect(source.locator('.cm-line').first()).toHaveText(interrupted.split('\n')[0]);
  const notice = editor.getByRole('status').filter({ hasText: recoveryNotice });
  await expect(notice).toBeVisible();

  await source.press('Control+a');
  await page.keyboard.insertText(`globalThis.__scoreweaveTestRan = localStorage.getItem('${evaluatingKey}')
$: note("a4").s("sine")`);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('scoreweave.learning-editor.code'))).toContain('localStorage.getItem');
  await expect(notice).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(globalThis, '__scoreweaveTestRan'))).toBeUndefined();

  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => page.evaluate(() => Reflect.get(globalThis, '__scoreweaveTestRan'))).toEqual(expect.any(String));
  await expect(notice).toBeHidden();
  expect(await page.evaluate(key => localStorage.getItem(key), evaluatingKey)).toBeNull();
});

test('saves imported source and sets the mark before evaluating it', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = `globalThis.__scoreweaveLinkMark = localStorage.getItem('${evaluatingKey}')
globalThis.__scoreweaveLinkCode = localStorage.getItem('scoreweave.learning-editor.code')
$: note("a4").s("sine")`;
  await pasteCode(editor.getByRole('textbox'), shareLink(source));

  await expect.poll(() => page.evaluate(() => Reflect.get(globalThis, '__scoreweaveLinkCode'))).toBe(source);
  expect(await page.evaluate(() => Reflect.get(globalThis, '__scoreweaveLinkMark'))).toEqual(expect.any(String));
  expect(await page.evaluate(key => localStorage.getItem(key), evaluatingKey)).toBeNull();
});

test('opens an interrupted share link without running its code until Play', async ({ page }) => {
  const loop = 'while(true){}';
  type Invocation = { code: string | null; mark: string | null };
  await page.addInitScript(({ codeKey, evaluatingKey }) => {
    const invocations: Invocation[] = [];
    Reflect.set(globalThis, '__scoreweaveLoopInvocations', invocations);

    const abort = () => {
      invocations.push({ code: localStorage.getItem(codeKey), mark: localStorage.getItem(evaluatingKey) });
      throw new Error('Loop execution intercepted by the test.');
    };
    // Replace the compiled loop so the test observes invocation without running it.
    const intercept = (args: unknown[]) =>
      /\bwhile\s*\(\s*true\s*\)\s*\{\s*\}/.test(String(args.at(-1))) ? abort : undefined;
    globalThis.Function = new Proxy(Function, {
      apply: (compile, receiver, args) => intercept(args) ?? Reflect.apply(compile, receiver, args),
      construct: (compile, args, newTarget) => intercept(args) ?? Reflect.construct(compile, args, newTarget),
    });
  }, { codeKey, evaluatingKey });

  const invocations = (): Promise<Invocation[]> =>
    page.evaluate(() => Reflect.get(globalThis, '__scoreweaveLoopInvocations'));
  const editor = await gotoLearningEditor(page);
  const textbox = editor.getByRole('textbox');
  await pasteCode(textbox, shareLink(loop));
  await expect(textbox.locator('.cm-line')).toHaveText(loop);
  await expect.poll(async () => (await invocations())[0]).toEqual({ code: loop, mark: expect.any(String) });

  // Restore the mark on reload, since the test's controlled throw allowed normal cleanup.
  const [{ mark: interruptedMark }] = await invocations();
  if (interruptedMark === null) throw new Error('The imported code ran without an evaluation mark.');
  await page.addInitScript(({ evaluatingKey, interruptedMark }) => {
    localStorage.setItem(evaluatingKey, interruptedMark);
  }, { evaluatingKey, interruptedMark });
  await page.reload();

  const recovered = await openLearningEditor(page);
  const notice = recovered.getByRole('status').filter({ hasText: recoveryNotice });
  const play = recovered.getByRole('button', { name: /^(Play|Abspielen)$/ });
  await expect(recovered.getByRole('textbox').locator('.cm-line')).toHaveText(loop);
  await expect(notice).toBeVisible();
  await expect(play).toBeEnabled();
  expect(await invocations()).toEqual([]);
  expect(await page.evaluate(key => localStorage.getItem(key), evaluatingKey)).toBe(interruptedMark);

  await play.click();
  await expect.poll(async () => (await invocations())[0]).toEqual({ code: loop, mark: expect.any(String) });
  expect((await invocations())[0].mark).not.toBe(interruptedMark);
  await expect(notice).toBeHidden();
  expect(await page.evaluate(key => localStorage.getItem(key), evaluatingKey)).toBeNull();
});

test('keeps linked async code marked while its sample map is pending across an edit', async ({ page }) => {
  let releaseMap!: () => void;
  const held = new Promise<void>(resolve => { releaseMap = resolve; });
  await page.route(/\/sounds\/[^?#]+\.json(?:\?|$)/, route => route.fulfill({ json: {} }));
  await page.route('**/crash-guard-map.json', async route => {
    await held;
    await route.fulfill({ json: {} });
  });

  const editor = await gotoLearningEditor(page);
  await expect(editor.getByRole('button', { name: /^(Play|Abspielen)$/ })).toBeEnabled();
  const textbox = editor.getByRole('textbox');
  const source = `samples('/crash-guard-map.json')
globalThis.__asyncCodeFinished = true
$: note("a4").s("sine")`;
  const mark = () => page.evaluate(key => localStorage.getItem(key), evaluatingKey);
  try {
    const requested = page.waitForRequest('**/crash-guard-map.json');
    await pasteCode(textbox, shareLink(source));
    await requested;
    expect(await mark()).toEqual(expect.any(String));

    await textbox.press('Control+a');
    await page.keyboard.insertText('globalThis.__syncCodeFinished = true\n$: note("c4").s("sine")');
    await expect.poll(() => page.evaluate(() => Reflect.get(globalThis, '__syncCodeFinished'))).toBe(true);
    expect(await mark()).toEqual(expect.any(String));
  } finally {
    releaseMap();
  }
  await expect.poll(() => page.evaluate(() => Reflect.get(globalThis, '__asyncCodeFinished'))).toBe(true);
  await expect.poll(mark).toBeNull();
});
