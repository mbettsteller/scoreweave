import { expect, test } from '@playwright/test';
import { evaluateLearningCode } from '../src/staff-band/strudel';
import { learningScope } from '../src/staff-band/learning-scope';
import { gotoLearningEditor } from './navigation';
import { observeOutput, outputPitch } from './web-audio';

test('exposes music and notation functions without the REPL or hardware integrations', () => {
  const scope = learningScope();
  for (const name of ['smooth', 'samples', 'tidal', 'mondo', 'dough']) expect(typeof scope[name]).toBe('function');
  for (const name of ['repl', 'Cyclist', 'NeoCyclist', 'midi', 'osc', 'serial', 'mqtt', 'websocket', 'gamepad', 'motion', 'hydra', 'csound']) {
    expect(Object.hasOwn(scope, name), name).toBe(false);
  }
});

test('evaluates a new Strudel pattern method in synchronous learner code', () => {
  const result = evaluateLearningCode(`function bend(pattern) {
  return pattern.smooth();
}

$melody: n(bend("0 2").segment(4)).s("marimba")._pianoroll()`);
  if (!result.ok) throw new Error(result.error.raw);
  expect(result.patterns.map(({ line, sounds }) => ({ line, sounds }))).toEqual([
    { line: 5, sounds: ['marimba'] },
  ]);
  expect(result.punchCards.map(({ line }) => line)).toEqual([5]);
  expect(result.patterns[0].pattern.queryArc(0, 1)).toHaveLength(4);
});

test('attributes an exception in a helper to the top-level call', () => {
  expect(evaluateLearningCode(`function fail() {
  throw new Error('A learner helper failed');
}

$: note("c4")
$bass: fail()`)).toMatchObject({
    ok: false, error: { kind: 'pattern', line: 6, raw: 'A learner helper failed' },
  });
});

test('attributes a piano roll created in a helper to the top-level call', () => {
  const result = evaluateLearningCode(`function card(pattern) {
  return pattern._pianoroll();
}
$: card(note("c4"))`);
  if (!result.ok) throw new Error(result.error.raw);
  expect(result.punchCards.map(({ line }) => line)).toEqual([4]);
});

test('validates the notes and sounds after an operator replaces their values', () => {
  const result = evaluateLearningCode('note("fish").s("unknown").set(note("c4").s("bd"))');
  if (!result.ok) throw new Error(result.error.raw);
  expect(result.patterns[0].sounds).toEqual(['bd']);
  expect(result.patterns[0].pattern.queryArc(0, 1).map(event => event.value)).toEqual([{ note: 'c4', s: 'bd' }]);
});

test('plays Tidal notation through the editor scope', async ({ page }) => {
  await observeOutput(page);
  const editor = await gotoLearningEditor(page);
  await editor.getByRole('textbox').press('Control+a');
  await page.keyboard.insertText('setcpm(112/4)\n$: tidal`note "a4" # s "sine"`');
  await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
  await expect.poll(() => outputPitch(page)).toBeCloseTo(440, -1);
});
