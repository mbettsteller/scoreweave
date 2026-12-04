import { expect, test, type Locator, type Page } from '@playwright/test';
import { gotoLearningEditor } from './navigation';

const mission = (number: number) => new RegExp(`^Mission ${number}(?:[.,:]|$)`);
const alternateTask = /^(Make a pattern change every cycle with <>|Lass ein Pattern mit <> in jedem Cycle wechseln)\.$/;
const speedTask = /^(Change the speed of a part with \.fast or \.slow|Ändere mit \.fast oder \.slow das Tempo eines Teils)\.$/;
const freeAlternate = /^(Free task|Freie Aufgabe): (Build a piece that changes every cycle|Bau ein Stück, das in jedem Cycle wechselt)\.$/;
const freeSpeed = /^(Free task|Freie Aufgabe): (Build a piece with parts at different speeds|Bau ein Stück mit Teilen in verschiedenem Tempo)\.$/;
const tied = /completed|geschafft/i;
const skip = /^(Skip|Überspringen)$/;
const undo = /^(Undo|Rückgängig)$/;
const tempo = 'setcpm(112/4)';
const melody = '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';
const bass = '$: note("<c2 g2>").s("triangle")';
const hats = '$: s("hh*8")';

const path = (editor: Locator) => editor.getByRole('region', { name: /^(Missions|Missionen)$/ });

async function writeCode(page: Page, editor: Locator, ...lines: string[]) {
  await editor.getByRole('textbox').press('Control+a');
  await page.keyboard.insertText([tempo, '', ...lines].join('\n'));
}

// Opens the editor with the first `count` Missions already done.
async function openWithDone(page: Page, count: number) {
  const done = ['pitch', 'sound', 'drums', 'hats', 'reverb', 'bass', 'euclid', 'rests', 'alternate'].slice(0, count);
  await page.goto('/');
  await page.evaluate(progress => localStorage.setItem('scoreweave.learning-editor.missions', progress),
    JSON.stringify({ done, hatGoal: 16 }));
  await page.reload();
  const editor = await gotoLearningEditor(page);
  return { editor, strip: path(editor) };
}

test.describe('Mission 9: alternation with <>', () => {
  test('is checked by what plays: a new part must change from cycle to cycle', async ({ page }) => {
    const { editor, strip } = await openWithDone(page, 8);
    await expect(strip.getByText(alternateTask)).toBeVisible();
    const knot = strip.getByRole('button', { name: mission(9) });
    // The example melody and a bass line alternate already; steady parts do not count.
    for (const lines of [[melody], [melody, bass], [melody, hats, '$: s("bd sd")']]) {
      await writeCode(page, editor, ...lines);
      await expect(knot).not.toHaveAccessibleName(tied);
    }
    await writeCode(page, editor, melody, '$: s("bd <sd hh>")');
    await expect(knot).toHaveAccessibleName(tied);
    await expect(strip.getByText(speedTask)).toBeVisible();
    await expect(strip.getByText(freeAlternate)).toBeVisible();
  });

  test('counts any alternating way, also in a high melodic part', async ({ page }) => {
    const { editor, strip } = await openWithDone(page, 8);
    await writeCode(page, editor, melody, '$: note("c5 e5").s("piano")');
    await expect(strip.getByRole('button', { name: mission(9) })).not.toHaveAccessibleName(tied);
    await writeCode(page, editor, melody, '$: note("c5 <e5 g5>").s("piano")');
    await expect(strip.getByRole('button', { name: mission(9) })).toHaveAccessibleName(tied);
  });

  test('counts a new alternating part also after the melody was flattened, and Skip passes then too', async ({ page }) => {
    const { editor, strip } = await openWithDone(page, 8);
    const flat = '$: note("c4 e4 g4 a4").s("marimba")._staff()';
    await writeCode(page, editor, flat);
    const knot = strip.getByRole('button', { name: mission(9) });
    await expect(knot).not.toHaveAccessibleName(tied);
    await writeCode(page, editor, flat, '$: s("bd <sd hh>")');
    await expect(knot).toHaveAccessibleName(tied);
    await writeCode(page, editor, flat);
    await strip.getByRole('button', { name: mission(9) }).click();
    await strip.getByRole('button', { name: skip }).click();
    await expect(editor.getByRole('textbox')).toContainText('bd <sd hh>');
  });

  test('Skip inserts one undoable line that passes', async ({ page }) => {
    const { editor, strip } = await openWithDone(page, 8);
    const lines = editor.getByRole('textbox').locator('.cm-line');
    await strip.getByRole('button', { name: skip }).click();
    await expect(lines).toHaveText([tempo, '', melody, '$: s("bd <sd hh>")']);
    await expect(strip.getByRole('button', { name: mission(9) })).toHaveAccessibleName(tied);
    await expect(strip.getByText(freeAlternate)).toBeVisible();
    await editor.getByRole('button', { name: undo }).click();
    await expect(lines).toHaveText([tempo, '', melody]);
  });
});

test.describe('Mission 10: .fast and .slow', () => {
  test('is checked by what plays: the melody must run at another speed', async ({ page }) => {
    const { editor, strip } = await openWithDone(page, 9);
    await expect(strip.getByText(speedTask)).toBeVisible();
    const knot = strip.getByRole('button', { name: mission(10) });
    for (const wrong of [
      melody,
      melody.replace('e4', 'f4'),
      melody.replace('c4 e4 g4 a4', 'c4 e4 g4 a4 b4'),
      melody.replace('._staff()', '.late(1/8)._staff()'),
    ]) {
      await writeCode(page, editor, wrong, bass, hats);
      await expect(knot).not.toHaveAccessibleName(tied);
    }
    await writeCode(page, editor, melody.replace('._staff()', '.fast(2)._staff()'));
    await expect(knot).toHaveAccessibleName(tied);
    await expect(strip.getByText(freeSpeed)).toBeVisible();
  });

  for (const control of ['.slow(2)', '.fast(1.5)', '.slow(3)']) {
    test(`counts ${control} on the melody, also after a note and a sound change`, async ({ page }) => {
      const { editor, strip } = await openWithDone(page, 9);
      const changed = melody.replace('e4', 'f4').replace('marimba', 'piano');
      await writeCode(page, editor, changed.replace('._staff()', `${control}._staff()`), bass, hats);
      await expect(strip.getByRole('button', { name: mission(10) })).toHaveAccessibleName(tied);
    });
  }

  test('counts a speed change written inside the mini notation', async ({ page }) => {
    const { editor, strip } = await openWithDone(page, 9);
    await writeCode(page, editor, '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>*2").s("marimba")._staff()');
    await expect(strip.getByRole('button', { name: mission(10) })).toHaveAccessibleName(tied);
  });

  test('Skip adds .fast(2) to the melody as one undoable edit', async ({ page }) => {
    const { editor, strip } = await openWithDone(page, 9);
    const lines = editor.getByRole('textbox').locator('.cm-line');
    await strip.getByRole('button', { name: skip }).click();
    await expect(lines).toHaveText([tempo, '', melody.replace('._staff()', '.fast(2)._staff()')]);
    await expect(strip.getByRole('button', { name: mission(10) })).toHaveAccessibleName(tied);
    await expect(strip.getByText(freeSpeed)).toBeVisible();
    await editor.getByRole('button', { name: undo }).click();
    await expect(lines).toHaveText([tempo, '', melody]);
  });

  test('Skip speeds up a multiline melody and keeps its other lines', async ({ page }) => {
    const { editor, strip } = await openWithDone(page, 9);
    const lines = ['$: note("c5").s("piano")', '$: note("<[c4 f4 g4 a4] [g4 f4 d4 c4]>")', '  .s("marimba")', '  ._staff()'];
    await writeCode(page, editor, ...lines);
    await strip.getByRole('button', { name: skip }).click();
    await expect(editor.getByRole('textbox').locator('.cm-line').filter({ hasText: /\S/ }))
      .toHaveText([tempo, lines[0], lines[1], '  .s("marimba").fast(2)', '  ._staff()']);
    await expect(strip.getByRole('button', { name: mission(10) })).toHaveAccessibleName(tied);
  });

  test('the free task after both Missions never blocks or checks', async ({ page }) => {
    const { editor, strip } = await openWithDone(page, 8);
    await strip.getByRole('button', { name: skip }).click();
    await strip.getByRole('button', { name: skip }).click();
    await expect(strip.getByText(freeSpeed)).toBeVisible();
    await writeCode(page, editor, '$: s("hh*4")');
    await expect(strip.getByRole('button', { name: mission(9) })).toHaveAccessibleName(tied);
    await expect(strip.getByRole('button', { name: mission(10) })).toHaveAccessibleName(tied);
  });
});
