import type { EditorView } from '@codemirror/view';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { gotoLearningEditor } from './navigation';
import { expectSilentOutput, observeOutput } from './web-audio';

type CodeContent = HTMLElement & { cmTile: { root: { view: EditorView } } };

async function openWord(page: Page, word: Locator, hover = false) {
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await word.tap();
  else if (hover) await word.hover();
  else await word.click();
}

test('opens localized function help below its line and explores a related function', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const word = editor.getByRole('textbox').getByText('s', { exact: true });
  const wordTop = (await word.boundingBox())!.y;
  await openWord(page, word, true);

  const card = editor.getByRole('region', { name: /^(Help|Hilfe) s$/ });
  const german = await page.evaluate(() => navigator.language.startsWith('de'));
  await expect(card).toContainText(german ? 'Wähle, was du hörst' : 'Choose what you hear');
  await expect(card.getByRole('button', { name: /^(Play|Abspielen) s$/ })).toBeVisible();
  expect((await card.boundingBox())!.y).toBeGreaterThan(wordTop);
  await expect(card).toContainText(german ? 'Probiere auch' : 'Try also');
  await card.getByRole('button', { name: 'note', exact: true }).click();
  await expect(editor.getByRole('region', { name: /^(Help|Hilfe) note$/ })).toContainText(
    german ? 'Wähle mit Notennamen' : 'Choose which pitches',
  );
  await expect(editor.getByRole('textbox')).toContainText('.s("marimba")');
});

test('completes smooth and shows its pinned reference help', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await source.evaluate(element => {
    const content = element as CodeContent;
    const { view } = content.cmTile.root;
    // Both updates land before CodeMirror can dispatch its queued focus transaction.
    content.focus();
    view.dispatch({ selection: { anchor: 0 } });
    view.dispatch({ selection: { anchor: 1 } });
  });
  await source.press('Control+a');
  await page.keyboard.insertText('$: "0 2".smoot');
  const menu = editor.getByRole('list', { name: /^(Completions|Vorschläge)$/ });
  const choice = menu.getByRole('button', { name: /^smooth\b/ });
  await expect(choice).toContainText(/continuous signal/i);
  await choice.click();
  await expect(source).toContainText('.smooth()');
  await editor.getByRole('heading', { name: 'Code', exact: true }).click();
  await openWord(page, source.getByText('smooth', { exact: true }));
  await expect(editor.getByRole('region', { name: /^(Help|Hilfe) smooth$/ })).toContainText(/continuous signal/i);
});

test('completes standalone samples and shows its Strudel reference help', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const menu = editor.getByRole('list', { name: /^(Completions|Vorschläge)$/ });
  await source.press('Control+a');
  await page.keyboard.insertText('await samp');

  const choice = menu.getByRole('button', { name: /^samples\b/ });
  await expect(choice).toContainText('Loads a collection of samples');
  await choice.click();
  await page.keyboard.insertText('{}');
  await expect(source).toHaveText('await samples({})');

  await editor.getByRole('heading', { name: 'Code', exact: true }).click();
  await openWord(page, source.getByText('samples', { exact: true }));
  const card = editor.getByRole('region', { name: /^(Help|Hilfe) samples$/ });
  await expect(card).toContainText('Loads a collection of samples');
  await expect(card.locator('p')).toHaveAttribute('lang', 'en');
});

test('offers standalone completion after a late syntax parse without more input', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await expect(editor.getByRole('button', { name: /^(Play|Abspielen)$/ })).toBeEnabled();
  await source.focus();
  await expect(source).toBeFocused();
  // The symbol bar's hidden state changes when CodeMirror reports focus to the editor.
  await expect(editor.locator('.learning-editor-symbols')).not.toHaveAttribute('hidden');

  const code = 'await samp';
  await source.evaluate((element, code) => {
    type ParseContext = {
      state: { doc: { toString(): string } };
      work(budget: number | (() => boolean), upto?: number): boolean;
    };
    const { view } = (element as CodeContent).cmTile.root;
    const { values } = view.state as typeof view.state & { values: Array<{ context?: ParseContext }> };
    const context = values.find(value => value?.context?.work)?.context;
    if (!context) throw new Error('CodeMirror has no parse context');
    const prototype: ParseContext = Object.getPrototypeOf(context);
    const work = prototype.work;
    // Exhaust the synchronous budgets for this edit. CodeMirror's idle parser can still finish it.
    prototype.work = function (budget, upto) {
      if (typeof budget === 'number' && this.state.doc.toString() === code) return false;
      return work.call(this, budget, upto);
    };
  }, code);

  await source.press('Control+a');
  await page.keyboard.insertText(code);
  const menu = editor.getByRole('list', { name: /^(Completions|Vorschläge)$/ });
  await expect(menu.getByRole('button', { name: /^samples\b/ })).toContainText('Loads a collection of samples');
  await expect(source).toBeFocused();
  await expect(source.locator('.cm-line')).toHaveText([code]);
});

test('leaves standalone functions out of method completion', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  const menu = editor.getByRole('list', { name: /^(Completions|Vorschläge)$/ });
  await source.press('Control+a');
  await page.keyboard.insertText('s("bd").sam');

  await expect(menu.getByRole('button', { name: /^samples\b/ })).toHaveCount(0);
});

test('shows reference help for the inline print function', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText('$: s("bd")._print()');
  await editor.getByRole('heading', { name: 'Code', exact: true }).click();
  await openWord(page, source.getByText('_print', { exact: true }));

  const card = editor.getByRole('region', { name: /^(Help|Hilfe) _print$/ });
  await expect(card).toContainText('scrollable widget inside the code');
});

test('explains a note with its localized name and an installed sound with its own preview', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText('$: note("b4").s("marimba")');
  await editor.getByRole('heading', { name: 'Code', exact: true }).click();
  await openWord(page, source.getByText('b4', { exact: false }).last());

  const german = await page.evaluate(() => navigator.language.startsWith('de'));
  const note = editor.getByRole('region', { name: /^(Help|Hilfe) b4$/ });
  await expect(note).toContainText(german ? 'H4' : 'B4');
  await openWord(page, source.getByText('marimba', { exact: false }).first());
  const sound = editor.getByRole('region', { name: /^(Help|Hilfe) marimba$/ });
  await expect(sound).toContainText(german ? 'Holz' : 'wooden');
  await expect(sound.getByRole('button', { name: /^(Play|Abspielen) marimba$/ })).toBeVisible();
});


test('shows Strudel reference help and plays its example offline', async ({ context, page }) => {
  await observeOutput(page);
  const editor = await gotoLearningEditor(page);
  await expect(editor.getByRole('button', { name: /^(Play|Abspielen)$/ })).toBeEnabled();
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText('$: s("bd sd").echo(2, 1/4, 0.6)');
  await editor.getByRole('heading', { name: 'Code', exact: true }).click();
  await context.setOffline(true);
  await expectSilentOutput(page, 100);

  await openWord(page, source.getByText('echo', { exact: true }));
  const card = editor.getByRole('region', { name: /^(Help|Hilfe) echo$/ });
  await expect(card).toContainText('Superimpose and offset multiple times, gradually decreasing the velocity');
  await expect(card).toContainText('s("bd sd").echo(3, 1/6, .8)');
  await card.getByRole('button', { name: /^(Play|Abspielen) echo$/ }).click();
  await expect.poll(() => page.evaluate(() => window.outputLevel!()), { intervals: [20, 40] }).toBeGreaterThan(0.005);
});

for (const control of ['octave', 'noise'] as const) {
  test(`previews the synth's ${control} control offline`, async ({ context, page }) => {
    await observeOutput(page);
    const editor = await gotoLearningEditor(page);
    await expect(editor.getByRole('button', { name: /^(Play|Abspielen)$/ })).toBeEnabled();
    const source = editor.getByRole('textbox');
    await source.press('Control+a');
    await page.keyboard.insertText(`$: note("a3").s("sine").${control}(1)`);
    await editor.getByRole('heading', { name: 'Code', exact: true }).click();
    await context.setOffline(true);
    await openWord(page, source.getByText(control, { exact: true }));

    const card = editor.getByRole('region', { name: new RegExp(`^(Help|Hilfe) ${control}$`) });
    await card.getByRole('button', { name: new RegExp(`^(Play|Abspielen) ${control}$`) }).click();
    const level = (frequency: number) => page.evaluate(frequency => window.outputLevelNear!(frequency), frequency);
    await expect.poll(() => level(220), { intervals: [20, 40] }).toBeGreaterThan(-42);
    if (control === 'octave') {
      await expect.poll(() => level(440), { intervals: [20, 40] }).toBeGreaterThan(-42);
    } else {
      await expect.poll(() => level(700), { intervals: [20, 40] }).toBeGreaterThan(-75);
    }
  });
}

test('ducks running music for a help example and restores the level afterwards', async ({ page }) => {
  await observeOutput(page);
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText('setcpm(120)\n$: note("a4").freq(450).s("sine").gain(0.35)');
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  const background = () => page.evaluate(() => window.outputLevelNear!(450));
  await expect.poll(background, { intervals: [20, 40] }).toBeGreaterThan(-40);
  const baseline = (await background())!;

  await openWord(page, source.getByText('note', { exact: true }));
  await editor.getByRole('region', { name: /^(Help|Hilfe) note$/ })
    .getByRole('button', { name: /^(Play|Abspielen) note$/ }).click();
  await expect.poll(() => page.evaluate(baseline => {
    const music = window.outputLevelNear!(450);
    const example = window.outputLevelNear!(130.81);
    return example > -48 && music > baseline - 18 && music < baseline - 7;
  }, baseline), { intervals: [20, 40] }).toBe(true);
  await expect.poll(background, { intervals: [20, 40], timeout: 6000 }).toBeGreaterThan(baseline - 2);
});

test('explains a function passed by name to another function', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const source = editor.getByRole('textbox');
  await source.press('Control+a');
  await page.keyboard.insertText('$: s("bd sd").sometimes(rev)');
  await editor.getByRole('heading', { name: 'Code', exact: true }).click();
  const point = await source.evaluate(element => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const start = node.textContent?.indexOf('rev') ?? -1;
      if (start < 0) continue;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + 3);
      const { x, y, width, height } = range.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    }
    throw new Error('The function name is missing from the source.');
  });
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  await expect(editor.getByRole('region', { name: /^(Help|Hilfe) rev$/ })).toContainText(/reverse order|umgekehrter Reihenfolge/);
});
