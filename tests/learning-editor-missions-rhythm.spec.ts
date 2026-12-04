import { expect, test, type Locator, type Page } from '@playwright/test';
import { gotoLearningEditor } from './navigation';

const mission = (number: number) => new RegExp(`^Mission ${number}(?:[.,:]|$)`);
const tied = /completed|geschafft/i;
const skip = /^(Skip|Überspringen)$/;
const undo = /^(Undo|Rückgängig)$/;
const euclidTask = /^(Make a drum pattern with Euclidean rhythm|Bau mit einem euklidischen Rhythmus ein Drum-Pattern)\.$/;
const restsTask = /^(Put rests into a rhythm|Setz Pausen in einen Rhythmus)\.$/;
const altTask = /^(Make a pattern change every cycle with <>|Lass ein Pattern mit <> in jedem Cycle wechseln)\.$/;
const freeEuclid = /^(Free task|Freie Aufgabe): (Build a piece around a Euclidean rhythm|Bau ein Stück um einen euklidischen Rhythmus)\.$/;
const freeRests = /^(Free task|Freie Aufgabe): (Build a piece where silence matters|Bau ein Stück, in dem die Stille zählt)\.$/;
const melody = '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';
const tempo = 'setcpm(112/4)';

const path = (editor: Locator) => editor.getByRole('region', { name: /^(Missions|Missionen)$/ });

async function writeCode(page: Page, editor: Locator, ...lines: string[]) {
  await editor.getByRole('textbox').press('Control+a');
  await page.keyboard.insertText([tempo, '', ...lines].join('\n'));
}

async function open(page: Page, number: number) {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  const knot = strip.getByRole('button', { name: mission(number) });
  await knot.click();
  return { editor, strip, knot };
}

const notEuclid = [
  '$: s("hh*8")', '$: s("bd*4")', '$: s("bd(4,8)")', '$: s("bd bd ~ bd ~ ~ ~ ~")', '$: s("bd(2,8)")',
  '$: s("bd ~ sd ~, hh*8")', '$: s("bd(3,8)").gain(0)',
];
const euclid = ['$: s("bd(3,8)")', '$: s("bd(5,8,2)")', '$: s("bd ~ ~ bd ~ ~ bd ~")', '$: s("hh").euclid(3,8)', '$: s("bd(3,8), hh*8")'];

test('Mission 7 stays open for patterns that are not an uneven Euclidean rhythm', async ({ page }) => {
  const { editor, strip, knot } = await open(page, 7);
  await expect(strip.getByText(euclidTask)).toBeVisible();
  await writeCode(page, editor, melody);
  await expect(knot).not.toHaveAccessibleName(tied);
  for (const wrong of notEuclid) {
    await writeCode(page, editor, melody, wrong);
    await expect(knot).not.toHaveAccessibleName(tied);
  }
});

for (const right of euclid) {
  test(`Mission 7 is done by what plays: ${right}`, async ({ page }) => {
    const { editor, strip, knot } = await open(page, 7);
    await writeCode(page, editor, melody, right);
    await expect(knot).toHaveAccessibleName(tied);
    await expect(strip.getByText(freeEuclid)).toBeVisible();
  });
}

test('Mission 8 counts silence in the melody and bass, not in drums', async ({ page }) => {
  const { editor, strip, knot } = await open(page, 8);
  await expect(strip.getByText(restsTask)).toBeVisible();
  for (const wrong of [
    [melody],
    [melody, '$: s("bd ~ sd ~")'],
    [melody, '$: s("bd(3,8)")'],
    [melody.replace('c4 e4 g4 a4', 'c4 e4 g4 a4').replace('.s("marimba")', '.s("marimba").gain(0)')],
  ]) {
    await writeCode(page, editor, ...wrong);
    await expect(knot).not.toHaveAccessibleName(tied);
  }
});

for (const right of [
  [melody.replace('c4 e4 g4 a4', 'c4 ~ g4 a4')],
  [melody, '$: note("c3 ~ g3 ~").s("triangle")'],
  [melody.replace('._staff()', '.struct("x ~ x x")._staff()')],
]) {
  test(`Mission 8 is done by what plays: ${right.at(-1)}`, async ({ page }) => {
    const { editor, strip, knot } = await open(page, 8);
    await writeCode(page, editor, ...right);
    await expect(knot).toHaveAccessibleName(tied);
    await expect(strip.getByText(freeRests)).toBeVisible();
  });
}

test('Skip inserts passing solutions for Missions 7 and 8 as undoable edits and the free tasks never block', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  for (let index = 0; index < 6; index++) await strip.getByRole('button', { name: skip }).click();
  const source = editor.getByRole('textbox').locator('.cm-line');
  await expect(strip.getByText(euclidTask)).toBeVisible();
  const before = await source.allTextContents();
  await strip.getByRole('button', { name: skip }).click();
  await expect(strip.getByRole('button', { name: mission(7) })).toHaveAccessibleName(tied);
  // The Euclid solution must not tick Mission 8 by itself.
  await expect(strip.getByRole('button', { name: mission(8) })).not.toHaveAccessibleName(tied);
  await expect(strip.getByText(freeEuclid)).toBeVisible();
  await expect(strip.getByText(restsTask)).toBeVisible();
  await expect(editor.getByRole('textbox')).toContainText(/\(\d,\d/);
  await editor.getByRole('button', { name: undo }).click();
  await expect(source).toHaveText(before);
  await strip.getByRole('button', { name: mission(7) }).click();
  await strip.getByRole('button', { name: skip }).click();
  await strip.getByRole('button', { name: skip }).click();
  await expect(strip.getByRole('button', { name: mission(8) })).toHaveAccessibleName(tied);
  await expect(strip.getByText(freeRests)).toBeVisible();
  await expect(strip.getByText(altTask)).toBeVisible();
  await editor.getByRole('button', { name: undo }).click();
  await expect(strip.getByRole('button', { name: mission(7) })).toHaveAccessibleName(tied);
});
