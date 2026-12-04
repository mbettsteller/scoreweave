import { expect, test } from '@playwright/test';
import { evaluateLearningCode } from '../src/staff-band/strudel';
import { gotoLearningEditor } from './navigation';

test('reads the website title and metadata tags, including repeated lists', () => {
  const result = evaluateLearningCode(`// "Night melody"
// @version 1.0
/* @by Alice, Bob
   @by Charlie
   @license CC0
   @tag melody, example */
$: note("c4")`);
  expect(result).toMatchObject({
    ok: true,
    metadata: { title: 'Night melody', version: '1.0', by: ['Alice', 'Bob', 'Charlie'], license: ['CC0'], tag: ['melody', 'example'] },
  });
});

test('applies the version filter envelope default while respecting an authored anchor', async ({ page }) => {
  await page.addInitScript(() => {
    const frequencies = new WeakSet<AudioParam>();
    const minimums: number[] = [];
    const createBiquadFilter = AudioContext.prototype.createBiquadFilter;
    const setValueAtTime = AudioParam.prototype.setValueAtTime;
    AudioContext.prototype.createBiquadFilter = function () {
      const filter = createBiquadFilter.call(this);
      frequencies.add(filter.frequency);
      return filter;
    };
    AudioParam.prototype.setValueAtTime = function (value, time) {
      if (frequencies.has(this)) minimums.push(value);
      return setValueAtTime.call(this, value, time);
    };
    Reflect.set(globalThis, '__filterEnvelopeMinimums', minimums);
  });

  const editor = await gotoLearningEditor(page);
  const textbox = editor.getByRole('textbox');
  const tune = 'setcps(0.5)\n$: note("c4").s("sine").lpf(400).lpenv(2)';
  const titled = '// "Night melody"\n// @version 1.0\n' + tune;
  for (const [source, minimum, title] of [
    [titled, 200, /^Night melody · /],
    [titled + '.fanchor(0)', 400, /^Night melody · /],
    [tune, 400, /^Code · Staffweave$/],
  ] as const) {
    await textbox.press('Control+a');
    await page.keyboard.insertText(source);
    await page.evaluate(() => { Reflect.get(globalThis, '__filterEnvelopeMinimums').length = 0; });
    await editor.getByRole('button', { name: /^(Play|Abspielen)$/ }).click();
    await expect.poll(() => page.evaluate(() => Reflect.get(globalThis, '__filterEnvelopeMinimums'))).toContain(minimum);
    await expect(page).toHaveTitle(title);
    await editor.getByRole('button', { name: /^(Stop|Stopp)$/ }).click();
  }
});
