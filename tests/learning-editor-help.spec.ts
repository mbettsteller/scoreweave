import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectSilentOutput, observeOutput } from './web-audio';

async function openCode(page: Page) {
  await page.goto('/');
  await page.getByRole('navigation', { name: /activities|aktivitäten/i })
    .getByRole('button', { name: 'Code', exact: true }).click();
  return page.getByRole('region', { name: 'Code', exact: true });
}

async function openWord(page: Page, word: Locator, hover = false) {
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await word.tap();
  else if (hover) await word.hover();
  else await word.click();
}

test('opens localized function help below its line and explores a related function', async ({ page }) => {
  const editor = await openCode(page);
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

test('explains a note with its localized name and an installed sound with its own preview', async ({ page }) => {
  const editor = await openCode(page);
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
  const editor = await openCode(page);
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

test('ducks running music for a help example and restores the level afterwards', async ({ page }) => {
  await observeOutput(page);
  const editor = await openCode(page);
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
  const editor = await openCode(page);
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
