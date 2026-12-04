import { expect, test, type Locator, type Page } from '@playwright/test';
import { gotoInstrumentDemo, openInstrumentDemo, openLearningEditor } from './navigation';

const codeKey = 'scoreweave.learning-editor.code';
const exampleStart = 'setcpm(112/4)\n\n$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';
const tuneLine = '$: note("<[c4 c4 c4 c4] [c4 c4 c4 c4]>").s("marimba")._staff()';
const drumLine = '$: s("hh*2 ~ hh*2 ~")';
// Open in code pads a Drum Loop to four lines; the unused ones stay off.
const drumLines = `${drumLine}\n_$: s("~")\n_$: s("~")\n_$: s("~")`;
const mission = (number: number) => new RegExp(`^Mission ${number}(?:[.,:]|$)`);
const tied = /completed|geschafft/i;

async function keepTune(page: Page) {
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Write a tune' }).press('Enter');
  const tune = page.getByRole('region', { name: 'Write a tune' });
  await tune.getByRole('button', { name: 'Keep', exact: true }).press('Enter');
  await expect(tune.getByRole('group', { name: 'Kept tunes' }).getByRole('button')).toBeVisible();
}

async function keepDrumLoop(page: Page) {
  await page.goto('/');
  await openInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const drums = page.getByRole('region', { name: 'Build a beat' });
  const choosingFile = page.waitForEvent('filechooser');
  await drums.getByRole('button', { name: 'Import', exact: true }).press('Enter');
  await (await choosingFile).setFiles({ name: 'drums.txt', mimeType: 'text/plain', buffer: Buffer.from(drumLine) });
  await drums.getByRole('group', { name: 'Choose a picture' }).getByRole('button', { name: 'Cat' }).press('Enter');
  await expect(drums.getByRole('group', { name: 'Kept beats' }).getByRole('button', { name: 'Cat' })).toBeVisible();
}

async function openEditor(page: Page) {
  await page.goto('/');
  const editor = await openLearningEditor(page);
  return { editor, strip: editor.getByRole('region', { name: /^(Missions|Missionen)$/ }) };
}

const savedCode = (page: Page) => page.evaluate(key => localStorage.getItem(key), codeKey);
const startGroup = (strip: Locator) => strip.getByRole('group', { name: /^(Start from|Starten mit)$/ });

async function typeCode(page: Page, editor: Locator, ...lines: string[]) {
  await editor.getByRole('textbox').press('Control+a');
  await page.keyboard.insertText(['setcpm(112/4)', '', ...lines].join('\n'));
}

test('without own material the Mission strip offers only the example start', async ({ page }) => {
  const { strip } = await openEditor(page);
  await expect(strip).toBeVisible();
  await expect(startGroup(strip)).toBeHidden();
  await expect(strip.getByRole('button', { name: /my Tune|my Drum Loop/i })).toHaveCount(0);
});

test('a kept Tune offers a start that swaps in the untouched example without asking', async ({ page }) => {
  await keepTune(page);
  const { editor, strip } = await openEditor(page);
  const group = startGroup(strip);
  await expect(group).toBeVisible();
  await expect(group.getByRole('button', { name: 'My Drum Loop' })).toHaveCount(0);
  page.on('dialog', dialog => { throw new Error(`Unexpected dialog: ${dialog.message()}`); });
  await group.getByRole('button', { name: 'My Tune' }).click();
  await expect(editor.getByRole('textbox')).toContainText('c4 c4 c4 c4');
  await expect(editor.getByRole('textbox')).not.toContainText('e4 g4 a4');
  expect(await savedCode(page)).toBe(`setcpm(112/4)\n\n${tuneLine}`);
});

test('starting from own material keeps learner code: it is added, never replaced', async ({ page }) => {
  await keepTune(page);
  await keepDrumLoop(page);
  const { editor, strip } = await openEditor(page);
  const mine = 'setcpm(90/4)\n\n$: s("bd*4")';
  await editor.getByRole('textbox').press('Control+a');
  await page.keyboard.insertText(mine);
  await expect.poll(() => savedCode(page)).toBe(mine);
  page.on('dialog', dialog => { throw new Error(`Unexpected dialog: ${dialog.message()}`); });
  await startGroup(strip).getByRole('button', { name: 'My Drum Loop' }).click();
  await expect.poll(() => savedCode(page)).toBe(`${mine}\n\n${drumLines}`);
  await startGroup(strip).getByRole('button', { name: 'My Tune' }).click();
  await expect.poll(() => savedCode(page)).toBe(`${mine}\n\n${drumLines}\n\n${tuneLine}`);
});

test('the example start asks before it replaces changed code', async ({ page }) => {
  await keepTune(page);
  const { editor, strip } = await openEditor(page);
  await typeCode(page, editor, '$: s("bd*4")');
  await expect.poll(() => savedCode(page)).toBe('setcpm(112/4)\n\n$: s("bd*4")');
  const example = startGroup(strip).getByRole('button', { name: 'Example' });
  page.once('dialog', dialog => dialog.dismiss());
  await example.click();
  expect(await savedCode(page)).toBe('setcpm(112/4)\n\n$: s("bd*4")');
  page.once('dialog', dialog => dialog.accept());
  await example.click();
  await expect.poll(() => savedCode(page)).toBe(exampleStart);
});

test('Missions check what plays from the own start, and the start survives a reload', async ({ page }) => {
  await keepTune(page);
  const { editor, strip } = await openEditor(page);
  await startGroup(strip).getByRole('button', { name: 'My Tune' }).click();
  const first = strip.getByRole('button', { name: mission(1) });
  await expect(first).not.toHaveAccessibleName(tied);
  await page.reload();
  await openLearningEditor(page);
  await expect(first).not.toHaveAccessibleName(tied);
  await typeCode(page, editor, tuneLine.replace('<[c4 c4 c4 c4]', '<[d4 c4 c4 c4]'));
  await expect(first).toHaveAccessibleName(tied);
});

test('Mission 10 counts .fast on the drums of a kept loop, not only on the melody', async ({ page }) => {
  await keepDrumLoop(page);
  await page.evaluate(progress => localStorage.setItem('scoreweave.learning-editor.missions', progress),
    JSON.stringify({ done: ['pitch', 'sound', 'drums', 'hats', 'reverb', 'bass', 'euclid', 'rests', 'alternate'], hatGoal: 16 }));
  const { editor, strip } = await openEditor(page);
  await startGroup(strip).getByRole('button', { name: 'My Drum Loop' }).click();
  const tenth = strip.getByRole('button', { name: mission(10) });
  await expect(tenth).not.toHaveAccessibleName(tied);
  await typeCode(page, editor, `${drumLine}.fast(2)`);
  await expect(tenth).toHaveAccessibleName(tied);
});

test('the Mission strip with own material keeps Play in view and stays inside the phone at 360x640', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await keepTune(page);
  await keepDrumLoop(page);
  const { editor, strip } = await openEditor(page);
  await expect(startGroup(strip)).toBeVisible();
  const play = await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).boundingBox();
  expect(play!.y + play!.height).toBeLessThanOrEqual(640);
  const box = await strip.boundingBox();
  for (const button of await startGroup(strip).getByRole('button').all()) {
    const at = await button.boundingBox();
    expect(at!.x).toBeGreaterThanOrEqual(box!.x);
    expect(at!.x + at!.width).toBeLessThanOrEqual(box!.x + box!.width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test.describe('German phone', () => {
  test.use({ locale: 'de-DE' });

  test('the choice is in German', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /^Instrumenten-Demo$/ }).click();
    await page.getByRole('button', { name: 'Schreibe eine Melodie' }).press('Enter');
    await page.getByRole('button', { name: 'Behalten', exact: true }).press('Enter');
    await expect(page.getByRole('group', { name: 'Gespeicherte Melodien' }).getByRole('button')).toBeVisible();
    await page.goto('/');
    await page.getByRole('navigation', { name: /aktivitäten/i }).getByRole('button', { name: 'Code', exact: true }).click();
    const strip = page.getByRole('region', { name: 'Missionen' });
    await expect(startGroup(strip).getByRole('button', { name: 'Meine Melodie' })).toBeVisible();
    await expect(startGroup(strip).getByRole('button', { name: 'Beispiel' })).toBeVisible();
  });
});
