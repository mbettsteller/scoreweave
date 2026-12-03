import { expect, test, type Page } from '@playwright/test';
import { evaluateLearningCode } from '../src/staff-band/strudel';
import { gotoLearningEditor } from './navigation';
import { observeOutput } from './web-audio';

async function enterCode(page: Page, source: string) {
  const editor = await gotoLearningEditor(page);
  const input = editor.getByRole('textbox', { name: 'Strudel code' });
  await input.press('Control+a');
  await page.keyboard.insertText(source);
  return { editor, input };
}

test('shows each inline visual under its code on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const code = [
    '$: note("c4").s("sine")._staff()',
    '$: note("e4").s("sine")._pianoroll()',
    '$: note("g4").s("sine")._punchcard()',
    '$: note("c5").s("sine")._scope({ width: 1000 })',
    '$: note("e5").s("sine")._spiral()',
    '$: note("g5").s("sine")._pitchwheel()',
    '$: note("a4").s("sine")._spectrum()',
    '$: note("b4").s("sine")._print()',
  ];
  const { editor } = await enterCode(page, code.join('\n'));
  await expect(editor.getByRole('img', { name: 'Piano roll' })).toHaveCount(2);
  await expect(editor.getByRole('img', { name: 'Oscilloscope' })).toBeVisible();
  await expect(editor.getByRole('img', { name: 'Spiral' })).toBeVisible();
  await expect(editor.getByRole('img', { name: 'Pitch wheel' })).toBeVisible();
  await expect(editor.getByRole('img', { name: 'Spectrum' })).toBeVisible();
  await expect(editor.getByRole('log', { name: 'Event values' })).toBeVisible();
  const ordered = await editor.locator('.cm-content').evaluate(content => {
    let line = '';
    return [...content.children].flatMap(element => {
      if (element.matches('.cm-line')) line = element.textContent ?? '';
      const label = element.getAttribute('aria-label');
      return label && element.matches('.staff-band, .learning-punch-card, .learning-visual')
        ? [{ call: line.match(/\.(_\w+)\(/)?.[1], label }] : [];
    });
  });
  expect(ordered).toEqual([
    { call: '_staff', label: 'Staff Band' }, { call: '_pianoroll', label: 'Piano roll' },
    { call: '_punchcard', label: 'Piano roll' }, { call: '_scope', label: 'Oscilloscope' },
    { call: '_spiral', label: 'Spiral' }, { call: '_pitchwheel', label: 'Pitch wheel' },
    { call: '_spectrum', label: 'Spectrum' }, { call: '_print', label: 'Event values' },
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(await editor.locator('.learning-visual canvas').evaluateAll(canvases => canvases.every(canvas => {
    const frame = canvas.closest('.learning-editor-frame')!.getBoundingClientRect();
    const { left, right } = canvas.getBoundingClientRect();
    return left >= frame.left && right <= frame.right;
  }))).toBe(true);
});

test('renders the full-size visual above the code and follows the audible events', async ({ page }) => {
  const { editor } = await enterCode(page, 'setcpm(120)\n$: note("~ c4 e4 g4").s("sine").spiral().pianoroll()._print()');
  const visual = editor.getByRole('region', { name: 'Pattern visual' });
  await expect(visual).toHaveCount(1);
  const canvas = visual.locator('canvas');
  await expect(canvas).toBeVisible();
  const before = await canvas.evaluate(canvas => (canvas as HTMLCanvasElement).toDataURL());
  const log = editor.getByRole('log', { name: 'Event values' });
  await expect(log).toBeEmpty();
  await editor.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(log).toContainText('note:c4');
  await expect.poll(() => canvas.evaluate((canvas, previous) =>
    (canvas as HTMLCanvasElement).toDataURL() !== previous, before)).toBe(true);
  await editor.getByRole('button', { name: 'Stop', exact: true }).click();
});

test('changing a live slider changes the sound and preserves the call in the copied code', async ({ page }) => {
  await observeOutput(page);
  const source = [
    'globalThis.sliderEvaluationCount = (globalThis.sliderEvaluationCount || 0) + 1',
    'setcpm(120)',
    '$: freq(slider(440,300,800,1)).s("sine").struct("x*4").gain(.25)',
  ].join('\n');
  const { editor, input } = await enterCode(page, source);
  const slider = editor.getByRole('slider', { name: 'Slider', exact: true });
  await expect(slider).toHaveValue('440');
  const evaluations = () => page.evaluate(() => Reflect.get(globalThis, 'sliderEvaluationCount'));
  const level = (frequency: number) => page.evaluate(frequency => window.outputLevelNear!(frequency), frequency);
  const before = await evaluations();
  await editor.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => level(440)).toBeGreaterThan(-45);
  await slider.press('End');
  await expect.poll(() => level(800)).toBeGreaterThan(-45);
  await expect(input).toContainText('slider(800,300,800,1)');
  expect(await evaluations()).toBe(before);

  await page.evaluate(() => {
    const target = document.createElement('textarea');
    target.setAttribute('aria-label', 'Paste target');
    document.body.append(target);
  });
  await input.press('Control+a');
  await input.press('Control+c');
  const paste = page.getByRole('textbox', { name: 'Paste target' });
  await paste.press('Control+v');
  await expect(paste).toHaveValue(source.replace('slider(440,', 'slider(800,'));
  await editor.getByRole('button', { name: 'Stop', exact: true }).click();
});


test('scope, spectrum, spiral and pitch wheel change as the editor plays', async ({ page }) => {
  const { editor } = await enterCode(page,
    'setcpm(120)\n$: note("c4 e4 g4 b4").s("sine").gain(.2)._scope()._spectrum()._spiral()._pitchwheel()');
  const canvases = editor.locator('.learning-visual canvas');
  await expect(canvases).toHaveCount(4);
  const pixels = () => canvases.evaluateAll(canvases => canvases.map(canvas => (canvas as HTMLCanvasElement).toDataURL()));
  const before = await pixels();
  const changed = new Set<number>();
  await editor.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => {
    (await pixels()).forEach((frame, i) => { if (frame !== before[i]) changed.add(i); });
    return changed.size;
  }).toBe(4);
  await editor.getByRole('button', { name: 'Stop', exact: true }).click();
});

test('a decimal slider value reaches the next pattern query and stays local to its evaluation', () => {
  const source = '$: s("sawtooth").lpenv(slider(1.104,0,8))';
  const result = evaluateLearningCode(source);
  const other = evaluateLearningCode(source);
  if (!result.ok || !other.ok) throw new Error('The slider pattern did not evaluate.');
  expect(result.sliders).toHaveLength(1);
  expect(result.patterns[0].pattern.queryArc(0, 1)[0].value).toMatchObject({ lpenv: 1.104 });
  result.sliders[0].value = 2;
  expect(result.patterns[0].pattern.queryArc(0, 1)[0].value).toMatchObject({ lpenv: 2 });
  expect(other.patterns[0].pattern.queryArc(0, 1)[0].value).toMatchObject({ lpenv: 1.104 });
});
