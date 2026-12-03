import { expect, test, type Locator, type Page } from '@playwright/test';
import { introLength, introState } from '../src/intro/script-timeline';
import { startCode } from '../src/learning-editor/progress';
import { evaluateLearningCode } from '../src/staff-band/strudel';
import { gotoLearningEditor } from './navigation';

declare global {
  interface Window { editorTempoStarts: number[] }
}

async function observeNoteStarts(page: Page, sound: 'synth' | 'sample' = 'synth', frequency?: number) {
  await page.addInitScript(({ sound, frequency }) => {
    const prototype = sound === 'synth' ? OscillatorNode.prototype : AudioBufferSourceNode.prototype;
    const start = prototype.start;
    window.editorTempoStarts = [];
    prototype.start = function (this: AudioScheduledSourceNode, ...args: number[]) {
      Reflect.apply(start, this, args);
      const matchesPitch = frequency === undefined
        || (this instanceof OscillatorNode && Math.abs(this.frequency.value - frequency) <= 0.1);
      if (args[0] > 0 && matchesPitch) window.editorTempoStarts.push(args[0]);
    };
  }, { sound, frequency });
}

async function expectSpacing(page: Page, seconds: number) {
  const starts = () => page.evaluate(() => [...new Set(window.editorTempoStarts)].sort((a, b) => a - b));
  await expect.poll(async () => (await starts()).length).toBeGreaterThanOrEqual(3);
  const [first, second, third] = await starts();
  expect(second - first).toBeCloseTo(seconds, 3);
  expect(third - second).toBeCloseTo(seconds, 3);
}

async function writeCode(page: Page, editor: Locator, source: string) {
  await editor.getByRole('textbox').press('Control+a');
  await page.keyboard.insertText(source);
}

const melody = '$: note("a4 a4 a4 a4").s("sine")._staff()';
const play = /^(Play|Abspielen)$/;
const stop = /^(Stop|Stopp)$/;

test('plays tempo-free code at 0.5 cps and honors an explicit setcpm', async ({ page }) => {
  await observeNoteStarts(page);
  const editor = await gotoLearningEditor(page);
  for (const [source, seconds] of [[melody, 0.5], [`setcpm(60)\n${melody}`, 0.25]] as const) {
    await writeCode(page, editor, source);
    await editor.getByRole('button', { name: play }).click();
    await expectSpacing(page, seconds);
    await editor.getByRole('button', { name: stop }).click();
    await page.evaluate(() => { window.editorTempoStarts = []; });
  }
});

test('all playable Intro revisions keep the authored 112 BPM', () => {
  const revisions = new Set(Array.from({ length: introLength + 1 }, (_, measure) => introState(measure).playable));
  for (const source of revisions) expect(evaluateLearningCode(source)).toMatchObject({ ok: true, cps: 112 / 4 / 60 });
});

test('a tempo-free help example keeps its 112 BPM pace independently of the editor', async ({ page }) => {
  await observeNoteStarts(page);
  const editor = await gotoLearningEditor(page);
  await writeCode(page, editor, startCode.replace('setcpm(112/4)', 'setcpm(60)'));
  await editor.getByRole('heading', { name: 'Code', exact: true }).click();
  await editor.getByRole('textbox').getByText('note', { exact: true }).click();
  await editor.getByRole('region', { name: /^(Help|Hilfe) note$/ })
    .getByRole('button', { name: /^(Play|Abspielen) note$/ }).click();
  await expectSpacing(page, 60 / 112);
});

test('a sound help example keeps its explicit tempo', async ({ page }) => {
  await observeNoteStarts(page, 'sample');
  const editor = await gotoLearningEditor(page);
  await editor.getByRole('textbox').getByText('marimba').click();
  await editor.getByRole('region', { name: /^(Help|Hilfe) marimba$/ })
    .getByRole('button', { name: /^(Play|Abspielen) marimba$/ }).click();
  await expectSpacing(page, 60 / 72 / 4);
});

for (const [prefix, line, seconds] of [['', 1, 0.5], ['setcpm(60)\n', 2, 0.25]] as const) {
  test(`a suggestion audition follows the ${prefix ? 'authored' : 'default'} score tempo`, async ({ page }) => {
    // Transposition raises A4 to A#4. The Mission-success chime uses different pitches.
    await observeNoteStarts(page, 'synth', 466.16);
    const editor = await gotoLearningEditor(page);
    await writeCode(page, editor, prefix + melody);
    const chip = new RegExp(`^(Melody, line|Melodie, Zeile) ${line}$`);
    await editor.getByRole('button', { name: chip }).click();
    await editor.getByRole('region', { name: chip }).getByRole('article', { name: /^(Transposition|Transponieren)$/ })
      .getByRole('button', { name: /^Play | abspielen$/ }).click();
    await expectSpacing(page, seconds);
  });
}
