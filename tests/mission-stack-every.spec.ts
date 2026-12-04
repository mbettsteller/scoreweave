import { expect, test, type Locator, type Page } from '@playwright/test';
import { gotoLearningEditor } from './navigation';

const mission = (number: number) => new RegExp(`^Mission ${number}(?:[.,:]|$)`);
const tied = /completed|geschafft/i;
const skip = /^(Skip|Überspringen)$/;
const tempo = 'setcpm(112/4)';
const melody = '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';
const drums = '$: s("bd ~ sd ~, hh*8")';

function path(editor: Locator) {
  return editor.getByRole('region', { name: /^(Missions|Missionen)$/ });
}

async function writeCode(page: Page, editor: Locator, ...lines: string[]) {
  await editor.getByRole('textbox').press('Control+a');
  await page.keyboard.insertText([tempo, '', ...lines].join('\n'));
}

async function knot(strip: Locator, number: number) {
  const button = strip.getByRole('button', { name: mission(number) });
  await button.click();
  return button;
}

test('Mission 11 is checked by what plays: a tone and a drum, or two tones, layered in one line', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  for (const wrong of [
    [melody],
    // Separate lines are not layers of one part.
    [melody, drums],
    // Drums alone, even stacked, are no layered melody and drum.
    [drums],
    ['$: stack(s("bd ~ sd ~"), s("hh*8"))'],
    // A layer that never sounds does not count.
    ['$: stack(note("c4 e4").s("piano"), s("bd").gain(0))'],
    // Layers that follow each other are not layers.
    ['$: seq(note("c4 e4").s("piano"), s("bd sd"))'],
  ]) {
    await writeCode(page, editor, ...wrong);
    await expect(await knot(strip, 11)).not.toHaveAccessibleName(tied);
  }
  await writeCode(page, editor, '$: stack(note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("piano"), s("bd ~ sd ~"))');
  await expect(strip.getByRole('button', { name: mission(11) })).toHaveAccessibleName(tied);
  await writeCode(page, editor, '$: note("c4 e4 g4 a4").s("piano").stack(s("hh*8"))');
  await expect(strip.getByRole('button', { name: mission(11) })).toHaveAccessibleName(tied);
});

test('Mission 11 also takes two tones of one instrument', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  await writeCode(page, editor, '$: stack(note("c4").s("piano"), note("e4").s("piano"))');
  await expect(await knot(strip, 11)).toHaveAccessibleName(tied);
});

test('Mission 12 is checked by what plays: a part that changes now and then', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  for (const wrong of [
    [melody],
    // Changing every other cycle is an alternation; the Mission text says "every 3 cycles or less often".
    [melody.replace('._staff()', '.every(2, x => x.rev())._staff()')],
    ['$: note("c4 e4 g4 a4").s("piano").every(4, x => x)'],
  ]) {
    await writeCode(page, editor, ...wrong);
    await expect(await knot(strip, 12)).not.toHaveAccessibleName(tied);
  }
  await writeCode(page, editor, melody.replace('._staff()', '.every(4, x => x.rev())._staff()'));
  await expect(strip.getByRole('button', { name: mission(12) })).toHaveAccessibleName(tied);
  await writeCode(page, editor, '$: s("hh*8").every(3, x => x.fast(2))');
  await expect(strip.getByRole('button', { name: mission(12) })).toHaveAccessibleName(tied);
  await writeCode(page, editor, '$: note("<c4 c4 c4 e4>").s("piano")');
  await expect(strip.getByRole('button', { name: mission(12) })).toHaveAccessibleName(tied);
});

for (const number of [11, 12]) {
  test(`Skip on Mission ${number} inserts a solution that passes, as one undoable edit`, async ({ page }) => {
    const editor = await gotoLearningEditor(page);
    const strip = path(editor);
    const source = editor.getByRole('textbox').locator('.cm-line');
    await knot(strip, number);
    await strip.getByRole('button', { name: skip }).click();
    await expect(strip.getByRole('button', { name: mission(number) })).toHaveAccessibleName(tied);
    await expect(editor.getByRole('textbox')).toContainText(number === 11 ? 'stack(' : '.every(');
    await editor.getByRole('button', { name: /^(Undo|Rückgängig)$/ }).click();
    await expect(source).toHaveText([tempo, '', melody]);
  });
}

test('Mission 12 solution also passes after the example drums and Mission 11 solution', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  await writeCode(page, editor, melody, drums);
  for (const number of [11, 12]) {
    await knot(strip, number);
    await strip.getByRole('button', { name: skip }).click();
    await expect(strip.getByRole('button', { name: mission(number) })).toHaveAccessibleName(tied);
  }
});
