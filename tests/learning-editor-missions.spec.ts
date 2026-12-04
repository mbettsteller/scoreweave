import { expect, test, type Locator, type Page } from '@playwright/test';
import { gotoLearningEditor, openLearningEditor } from './navigation';
import { expectSilentOutput, observeOutput, outputPitch } from './web-audio';

const mission = (number: number) => new RegExp(`^Mission ${number}(?:[.,:]|$)`);
const tasks = [
  /^(Change a note of the melody|Ändere eine Note der Melodie)\.$/,
  /^(Give the melody another sound|Gib der Melodie einen anderen Klang)\.$/,
  /^(Add a drum|Füg eine Trommel hinzu)\.$/,
  /^(Make the hi-hats twice as fast|Mach die Hihats doppelt so schnell)\.$/,
  /^(Give the melody reverb|Gib der Melodie Hall)\.$/,
  /^(Get a fitting bass|Hol dir einen passenden Bass)\.$/,
  /^(Make a drum pattern with Euclidean rhythm|Bau mit einem euklidischen Rhythmus ein Drum-Pattern)\.$/,
  /^(Put rests into a rhythm|Setz Pausen in einen Rhythmus)\.$/,
  /^(Make a pattern change every cycle with <>|Lass ein Pattern mit <> in jedem Cycle wechseln)\.$/,
  /^(Change the speed of a part with \.fast or \.slow|Ändere mit \.fast oder \.slow das Tempo eines Teils)\.$/,
  /^(Layer a tone and a drum with stack|Schichte einen Ton und ein Drum mit stack)\.$/,
  /^(Make something special happen now and then with \.every \(every 3 cycles or less often\)|Lass mit \.every ab und zu etwas Besonderes passieren \(alle 3 Cycles oder seltener\))\.$/,
];
const freeTasks = [
  /^(Free task|Freie Aufgabe): (Build a piece around a Euclidean rhythm|Bau ein Stück um einen euklidischen Rhythmus)\.$/,
  /^(Free task|Freie Aufgabe): (Build a piece where silence matters|Bau ein Stück, in dem die Stille zählt)\.$/,
  /^(Free task|Freie Aufgabe): (Build a piece that changes every cycle|Bau ein Stück, das in jedem Cycle wechselt)\.$/,
  /^(Free task|Freie Aufgabe): (Build a piece with parts at different speeds|Bau ein Stück mit Teilen in verschiedenem Tempo)\.$/,
  /^(Free task|Freie Aufgabe): (Build a piece from layers|Bau ein Stück aus Schichten)\.$/,
  /^(Free task|Freie Aufgabe): (Build a piece with a surprise now and then|Bau ein Stück mit einer Überraschung ab und zu)\.$/,
];
const melody = '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';
const tempo = 'setcpm(112/4)';
const drums = '$: s("bd ~ sd ~, hh*8")';

function path(editor: Locator) {
  return editor.getByRole('region', { name: /^(Missions|Missionen)$/ });
}

async function writeCode(page: Page, editor: Locator, ...lines: string[]) {
  await editor.getByRole('textbox').press('Control+a');
  await page.keyboard.insertText([tempo, '', ...lines].join('\n'));
}

test('learning-editor enters Mission 1, ties its knot for a pitch replacement and opens Mission 2', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  await expect(strip.getByText(tasks[0])).toBeVisible();
  for (const wrong of [
    melody.replace('<[c4 e4 g4 a4] [g4 f4 d4 c4]>', '<[60 64 67 69] [67 65 62 60]>'),
    melody.replace('e4', '~'),
    melody.replace('._staff()', '.fast(2)._staff()'),
    melody.replace('marimba', 'piano'),
  ]) {
    await writeCode(page, editor, wrong);
    await expect(await selectMission(strip, 1)).not.toHaveAccessibleName(tied);
  }
  await writeCode(page, editor, melody.replace('c4 e4 g4 a4', '60 65 67 69'));
  await expect(strip.getByRole('button', { name: mission(1) })).toHaveAccessibleName(/complete|geschafft/i);
  await expect(strip.getByText(tasks[1])).toBeVisible();
  await expect(editor.getByRole('textbox')).toContainText('60 65 67 69');
});

const tied = /completed|geschafft/i;

async function selectMission(strip: Locator, number: number) {
  const knot = strip.getByRole('button', { name: mission(number) });
  await knot.click();
  return knot;
}

test('learning-editor counts a pitch change when the attacks also shift in time', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  await writeCode(page, editor, melody.replace('._staff()', '.transpose(1).late(1/8)._staff()'));
  await expect(strip.getByRole('button', { name: mission(1) })).toHaveAccessibleName(tied);
  await expect(strip.getByText(tasks[1])).toBeVisible();
});

test('learning-editor leaves Mission 1 open for timing shifts and rests alone', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  for (const timingOnly of [
    melody.replace('._staff()', '.late(1/4)._staff()'),
    melody.replace('._staff()', '.fast(2).late(3/16)._staff()'),
    melody.replace('e4', '~').replace('._staff()', '.late(3/8)._staff()'),
  ]) {
    await writeCode(page, editor, timingOnly);
    await expect(await selectMission(strip, 1)).not.toHaveAccessibleName(tied);
    await expect(strip.getByText(tasks[0])).toBeVisible();
  }
});

test('learning-editor keeps the lead melody as the target when changing its sound', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  for (const wrong of [
    [melody, '$: note("c4").s("piano")'],
    [melody.replace('marimba', 'marimab')],
    [melody.replace('.s("marimba")', '.s("piano").gain(0)')],
  ]) {
    await writeCode(page, editor, ...wrong);
    await expect(await selectMission(strip, 2)).not.toHaveAccessibleName(tied);
    await expect(strip.getByText(tasks[1])).toBeVisible();
  }
  await writeCode(page, editor, melody.replace('.s("marimba")', '.sound("piano")'));
  await expect(strip.getByRole('button', { name: mission(2) })).toHaveAccessibleName(tied);
  await expect(strip.getByText(tasks[0])).toBeVisible();
});

test('learning-editor accepts a sounding drum line when it plays with the melody', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  for (const wrong of ['$: s("sine")', '$: s("hh").gain(0)', '$: s("sd").velocity(0)', '$: s("~")']) {
    await writeCode(page, editor, melody, wrong);
    await expect(await selectMission(strip, 3)).not.toHaveAccessibleName(tied);
  }
  await writeCode(page, editor, melody, '$: sound("~ sd")');
  await expect(strip.getByRole('button', { name: mission(3) })).toHaveAccessibleName(tied);
});

test('learning-editor doubles distinct hi-hat strikes when the spelling changes', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  await writeCode(page, editor, melody, drums);
  await selectMission(strip, 4);
  for (const wrong of ['$: s("hh*8, hh*8")', '$: s("hh*12")', '$: s("hh*16").gain(0)']) {
    await writeCode(page, editor, melody, wrong);
    await expect(await selectMission(strip, 4)).not.toHaveAccessibleName(tied);
  }
  await writeCode(page, editor, melody, drums.replace('hh*8', 'hh!16'));
  await expect(strip.getByRole('button', { name: mission(4) })).toHaveAccessibleName(tied);
});

test('learning-editor keeps a custom hi-hat baseline across reloads', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  const changed = melody.replace('e4', 'f4').replace('marimba', 'piano');
  await writeCode(page, editor, changed, drums.replace('hh*8', 'hh*12'));
  await expect(strip.getByText(tasks[3])).toBeVisible();
  await writeCode(page, editor, changed, drums.replace('hh*8', 'hh*16'));
  await expect(await selectMission(strip, 4)).not.toHaveAccessibleName(tied);
  await page.reload();
  await openLearningEditor(page);
  await expect(strip.getByText(tasks[3])).toBeVisible();
  await expect(editor.getByRole('textbox')).toContainText('hh*16');
  await writeCode(page, editor, changed, drums.replace('hh*8', 'hh*24'));
  await expect(strip.getByText(tasks[4])).toBeVisible();
});

test('learning-editor requires positive reverb on a melody attack', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  for (const lines of [
    [melody.replace('._staff()', '.room(0).roomsize(2)._staff()')],
    [melody, `${drums}.room(0.5)`, '$: note("c2").room(1)'],
  ]) {
    await writeCode(page, editor, ...lines);
    await expect(await selectMission(strip, 5)).not.toHaveAccessibleName(tied);
  }
  await writeCode(page, editor, melody.replace('._staff()', '.room(1/2)._staff()'));
  await expect(strip.getByRole('button', { name: mission(5) })).toHaveAccessibleName(tied);
});

test('learning-editor needs a bass in a separate line strictly below C3', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  for (const lines of [
    [melody.replace('._staff()', '.transpose(-24)._staff()')],
    [melody, '$: note("c3").s("triangle")'],
    [melody, '$: note("<c2 c3>").s("triangle")'],
    [melody, '$: s("triangle").n(36)'],
    [melody, '$: n(36)'],
    [melody, '$: note("c2").gain(0)'],
  ]) {
    await writeCode(page, editor, ...lines);
    await expect(await selectMission(strip, 6)).not.toHaveAccessibleName(tied);
  }
  await writeCode(page, editor, melody, '$: sound("triangle").note("<36 43>")');
  await expect(strip.getByRole('button', { name: mission(6) })).toHaveAccessibleName(tied);
  await expect(strip.getByText(tasks[0])).toBeVisible();
});

const skip = /^(Skip|Überspringen)$/;
const undo = /^(Undo|Rückgängig)$/;
const playground = /^(Playground|Freies Spiel)$/;
const resume = /^(Continue missions|Missionen fortsetzen)$/;
const review = /^(Review missions|Missionen ansehen)$/;

test('learning-editor Skip applies all six examples, each as one undoable edit', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  const source = editor.getByRole('textbox').locator('.cm-line');
  const changedNote = melody.replace('e4', 'f4');
  const piano = changedNote.replace('marimba', 'piano');
  const fastDrums = drums.replace('hh*8', 'hh*16');
  const withRoom = piano.replace('._staff()', '.room(0.5)._staff()');
  const examples = [
    [changedNote], [piano], [piano, drums], [piano, fastDrums],
    [withRoom, fastDrums], [withRoom, fastDrums, '$: note("<c2 g2>").s("triangle")'],
  ];
  for (const [index, lines] of examples.entries()) {
    await expect(strip.getByText(tasks[index])).toBeVisible();
    await strip.getByRole('button', { name: skip }).click();
    await expect(source).toHaveText([tempo, '', ...lines]);
    await expect(strip.getByRole('button', { name: mission(index + 1) })).toHaveAccessibleName(tied);
    await expect(strip.getByText(tasks[index + 1])).toBeVisible();
    await editor.getByRole('button', { name: undo }).click();
    await expect(source).toHaveText([tempo, '', ...(examples[index - 1] ?? [melody])]);
    await selectMission(strip, index + 1);
    await strip.getByRole('button', { name: skip }).click();
    await expect(source).toHaveText([tempo, '', ...lines]);
  }
});


test('learning-editor Skip restores a playable score from an unfinished draft as one undoable edit', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  const tunedMelody = melody.replace('._staff()', '.gain(0.7)._staff()');
  const backing = '$: note("d2").s("triangle")';
  await writeCode(page, editor, tunedMelody, backing);
  await expect(await selectMission(strip, 1)).not.toHaveAccessibleName(tied);

  const draft = tunedMelody.replace('"marimba"', '"marimba');
  await writeCode(page, editor, draft, backing);
  const error = editor.getByRole('status').filter({ hasText: /quote is missing|Anführungszeichen/i });
  await expect(error).toBeVisible();
  await strip.getByRole('button', { name: skip }).click();
  await expect(strip.getByText(tasks[1])).toBeVisible();
  await expect(error).toBeHidden();
  const codeLines = editor.getByRole('textbox').locator('.cm-line').filter({ hasText: /\S/ });
  await expect(codeLines).toHaveText([tempo, tunedMelody.replace('e4', 'f4'), backing]);

  await editor.getByRole('button', { name: undo }).click();
  await expect(codeLines).toHaveText([tempo, draft, backing]);
  await expect(error).toBeVisible();
});

test('learning-editor Skip replaces excess hats inside nested drums and preserves the other code', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  await expect(await selectMission(strip, 4)).not.toHaveAccessibleName(tied);

  const mixed = '  $: s("[bd <hh:2 hh!3>], [sd hh]*32").gain(.6) // keep this mix';
  const other = '$: note("d2").s("triangle").gain(.11) // keep this bass';
  await writeCode(page, editor, melody, mixed, other);
  await expect(await selectMission(strip, 4)).not.toHaveAccessibleName(tied);
  await strip.getByRole('button', { name: skip }).click();
  await expect(strip.getByRole('button', { name: mission(4) })).toHaveAccessibleName(tied);
  const lines = editor.getByRole('textbox').locator('.cm-line');
  await expect.poll(() => lines.allTextContents()).toEqual([tempo, '', melody,
    '  $: s("[bd <~:2 ~!3>], [sd ~]*32").gain(.6) // keep this mix', other, '$: s("hh*16")']);

  await editor.getByRole('button', { name: undo }).click();
  await expect.poll(() => lines.allTextContents()).toEqual([tempo, '', melody, mixed, other]);
});

test('learning-editor enters the Playground before Mission 1 and counts all results already in the score', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  await strip.getByRole('button', { name: playground }).click();
  await expect(strip).toBeHidden();
  const finalMelody = melody.replace('e4', 'f4').replace('marimba', 'piano').replace('._staff()', '.room(0.5)._staff()');
  const finalDrums = drums.replace('hh*8', 'hh*16');
  const bass = '$: note("<c2 g2>").s("triangle")';
  await writeCode(page, editor, finalMelody, finalDrums, bass);
  await editor.getByRole('button', { name: resume }).click();
  await expect(strip.getByText(tasks[6])).toBeVisible();
  await expect(editor.getByRole('textbox').locator('.cm-line')).toHaveText([tempo, '', finalMelody, finalDrums, bass]);

  await page.reload();
  await openLearningEditor(page);
  await expect(strip.getByText(tasks[6])).toBeVisible();
  await expect(editor.getByRole('textbox').locator('.cm-line')).toHaveText([tempo, '', finalMelody, finalDrums, bass]);
  await selectMission(strip, 1);
  await expect(strip.getByText(tasks[0])).toBeVisible();
  for (const number of [1, 2, 3, 4, 5, 6]) {
    await expect(strip.getByRole('button', { name: mission(number) })).toHaveAccessibleName(tied);
  }
  await selectMission(strip, 6);
  await expect(strip.getByText(tasks[5])).toBeVisible();
});

test('learning-editor asks before clearing saved code and progress', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  const source = editor.getByRole('textbox');
  const changedNote = melody.replace('e4', 'f4');
  await writeCode(page, editor, changedNote);
  await expect(strip.getByText(tasks[1])).toBeVisible();
  await page.reload();
  await openLearningEditor(page);
  await expect(strip.getByText(tasks[1])).toBeVisible();
  await expect(source).toContainText(changedNote);
  const options = /^(Mission options|Missionsoptionen)$/;
  const startOver = /^(Start over|Von vorn)$/;
  const confirmation = editor.getByRole('dialog');
  await strip.getByRole('button', { name: options }).click({ timeout: 5000 });
  await strip.getByRole('button', { name: startOver }).click();
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: /^(Cancel|Abbrechen)$/ }).click();
  await expect(confirmation).toBeHidden();
  await expect(strip.getByText(tasks[1])).toBeVisible();
  await expect(source).toContainText(changedNote);

  await strip.getByRole('button', { name: options }).click();
  await strip.getByRole('button', { name: startOver }).click();
  await confirmation.getByRole('button', { name: startOver }).click();
  await expect(strip.getByText(tasks[0])).toBeVisible();
  await expect(source).toContainText(melody);
  await expect(editor.getByRole('button', { name: undo })).toBeDisabled();
  await page.reload();
  await openLearningEditor(page);
  await expect(strip.getByText(tasks[0])).toBeVisible();
  await expect(strip.getByRole('button', { name: mission(1) })).not.toHaveAccessibleName(tied);
  await expect(source).toContainText(melody);
});


test('learning-editor plays a short success sound for a newly tied knot', async ({ page }) => {
  await observeOutput(page);
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  await expectSilentOutput(page, 100);
  await writeCode(page, editor, melody.replace('e4', 'f4'));
  await expect.poll(() => outputPitch(page), { intervals: [20, 40], timeout: 2000 }).toBeGreaterThan(0);
  await expect(strip.getByText(tasks[1])).toBeVisible();
  await expectSilentOutput(page, 350, async () => { await selectMission(strip, 1); });
});

test('learning-editor keeps a multiline Staff Band melody as the target for checks and Skip', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  const accompaniment = '$: note("c5").s("piano")';
  const lines = [accompaniment, '$: note("<[c4 f4 g4 a4] [g4 f4 d4 c4]>")', '  .s("marimba")', '  ._staff()'];
  await writeCode(page, editor, ...lines);
  await expect(strip.getByText(tasks[1])).toBeVisible();
  await expect(strip.getByRole('button', { name: mission(2) })).not.toHaveAccessibleName(tied);
  await strip.getByRole('button', { name: skip }).click();
  const codeLines = editor.getByRole('textbox').locator('.cm-line').filter({ hasText: /\S/ });
  await expect(codeLines).toHaveText([tempo, ...lines.map(line => line.replace('marimba', 'piano'))]);
  await expect(strip.getByText(tasks[2])).toBeVisible();
});

test('learning-editor keeps progress saved before the path grew to twelve', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('scoreweave.learning-editor.missions',
    JSON.stringify({ done: ['pitch', 'sound', 'drums', 'hats', 'reverb', 'bass'], hatGoal: 16 })));
  await page.reload();
  const editor = await openLearningEditor(page);
  const strip = path(editor);
  for (const number of [1, 2, 3, 4, 5, 6]) {
    await expect(strip.getByRole('button', { name: mission(number) })).toHaveAccessibleName(tied);
  }
  for (const number of [7, 8, 9, 10, 11, 12]) {
    await expect(strip.getByRole('button', { name: mission(number) })).not.toHaveAccessibleName(tied);
  }
  await expect(strip.getByText(tasks[6])).toBeVisible();
});

test('learning-editor shows a free task after Skip that never checks or blocks', async ({ page }) => {
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  for (let index = 0; index < 6; index++) {
    await expect(strip.getByText(tasks[index])).toBeVisible();
    await expect(strip.getByText(/^(Free task|Freie Aufgabe):/)).toBeHidden();
    await strip.getByRole('button', { name: skip }).click();
  }
  for (let index = 6; index < 12; index++) {
    await expect(strip.getByText(tasks[index])).toBeVisible();
    await strip.getByRole('button', { name: skip }).click();
    await expect(strip.getByRole('button', { name: mission(index + 1) })).toHaveAccessibleName(tied);
    await expect(strip.getByText(freeTasks[index - 6])).toBeVisible();
    if (index < 11) {
      // Next Mission is already open and the learner may play or leave at once.
      await expect(strip.getByText(tasks[index + 1])).toBeVisible();
    }
  }
  // The strip stays for the last free task, with nothing left to skip.
  await expect(strip).toBeVisible();
  await expect(strip.getByRole('button', { name: skip })).toBeHidden();
  const code = editor.getByRole('textbox');
  await writeCode(page, editor, melody, '$: s("hh*4")');
  await expect(strip.getByText(freeTasks[5])).toBeVisible();
  for (let number = 1; number <= 12; number++) {
    await expect(strip.getByRole('button', { name: mission(number) })).toHaveAccessibleName(tied);
  }
  await expect(code).toContainText('hh*4');
  await strip.getByRole('button', { name: playground }).click();
  await expect(strip).toBeHidden();
  await expect(editor.getByRole('button', { name: review })).toBeVisible();
  await editor.getByRole('button', { name: review }).click();
  await expect(strip.getByText(/^(Free task|Freie Aufgabe):/)).toBeHidden();
  await selectMission(strip, 8);
  await expect(strip.getByText(tasks[7])).toBeVisible();
  await expect(strip.getByText(/^(Free task|Freie Aufgabe):/)).toBeHidden();
});

test('learning-editor fits twelve knots and the free task in the strip at 360x640', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const editor = await gotoLearningEditor(page);
  const strip = path(editor);
  for (let index = 0; index < 7; index++) await strip.getByRole('button', { name: skip }).click();
  await expect(strip.getByText(freeTasks[0])).toBeVisible();
  const box = await strip.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  for (let number = 1; number <= 12; number++) {
    const knot = await strip.getByRole('button', { name: mission(number) }).boundingBox();
    expect(knot!.x).toBeGreaterThanOrEqual(box!.x);
    expect(knot!.x + knot!.width).toBeLessThanOrEqual(box!.x + box!.width);
    expect(knot!.width).toBeGreaterThanOrEqual(44);
    expect(knot!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await expect(strip.getByRole('button', { name: skip })).toBeVisible();
});
