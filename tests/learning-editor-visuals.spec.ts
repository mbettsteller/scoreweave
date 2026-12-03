import { expect, test, type Locator, type Page } from '@playwright/test';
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

declare global {
  interface Window {
    inlineVisualClock: { onsets: number[]; cycle: number; renderCycle: number; audibleCycle: number };
  }
}

async function controlInlineVisualClock(page: Page, frequencies: number[]) {
  await page.addInitScript(frequencies => {
    window.inlineVisualClock = { onsets: [], cycle: -0.1, renderCycle: 0, audibleCycle: 0 };
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when = 0) {
      if (when > 0 && frequencies.some(frequency => Math.abs(this.frequency.value - frequency) < 0.1)) {
        window.inlineVisualClock.onsets.push(when);
      }
      start.call(this, when);
    };
    AudioContext.prototype.getOutputTimestamp = function () {
      // The fixture uses one cycle per second. Anchor the test's audible position
      // to the real scheduled oscillator while leaving Web Audio rendering live.
      const { onsets: [first], cycle } = window.inlineVisualClock;
      const limit = first === undefined ? 0 : first + cycle;
      window.inlineVisualClock.renderCycle = first === undefined ? 0 : this.currentTime - first;
      const contextTime = Math.max(0, Math.min(this.currentTime - 0.1, limit));
      window.inlineVisualClock.audibleCycle = first === undefined ? 0 : contextTime - first;
      return { contextTime, performanceTime: performance.now() };
    };
  }, frequencies);
}

function activeCanvasColor(canvas: Locator) {
  return canvas.evaluate(element => {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let red = 0;
    let lime = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 32 || pixels[i + 2] > 64) continue;
      if (pixels[i] > 180 && pixels[i + 1] < 64) red++;
      if (pixels[i + 1] > 180 && pixels[i] < 64) lime++;
    }
    return { red: red > 8, lime: lime > 8 };
  });
}

function waveformHeight(canvas: Locator) {
  return canvas.evaluate(element => {
    const canvas = element as HTMLCanvasElement;
    const { width, height } = canvas;
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
    let top = height;
    let bottom = -1;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] < 64) continue;
      const row = Math.floor(i / (width * 4));
      top = Math.min(row, top);
      bottom = Math.max(row, bottom);
    }
    return Math.max(0, bottom - top + 1);
  });
}

function newestSpectrumPeak(canvas: Locator) {
  return canvas.evaluate(element => {
    const canvas = element as HTMLCanvasElement;
    const { width, height } = canvas;
    const column = canvas.getContext('2d')!.getImageData(width - 1, 0, 1, height).data;
    let peak = 0;
    let alpha = 0;
    for (let row = 0; row < height; row++) {
      const opacity = column[row * 4 + 3];
      if (opacity <= alpha) continue;
      peak = row / height;
      alpha = opacity;
    }
    return { peak, alpha };
  });
}

function scopeCrossings(canvas: Locator) {
  return canvas.evaluate(element => {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas.getContext('2d')!.getImageData(0, Math.round(canvas.height / 2), canvas.width, 1).data;
    let runs = 0;
    let previous = false;
    for (let x = 0; x < canvas.width; x++) {
      const current = pixels[x * 4 + 3] > 64;
      if (current && !previous) runs++;
      previous = current;
    }
    return runs;
  });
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

test('names each live slider and gives it a phone-sized touch target', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const { editor, input } = await enterCode(page, [
    'const resonance = slider(0.4,0,1)',
    '$: note("c4 e4").s("sine").lpq(resonance)',
    '  .lpf(slider(800,200,2000,1))',
    '  .gain(slider(0.5,0,1))',
    '  .gain(slider(0.5,0,1))',
  ].join('\n'));
  const sliders = editor.getByRole('slider');
  await expect(sliders).toHaveCount(4);
  const targets = await sliders.evaluateAll(elements => elements.map(element => {
    const { width, height } = element.getBoundingClientRect();
    return { width, height };
  }));
  expect.soft(Math.min(...targets.map(target => target.width)), 'Smallest slider target width').toBeGreaterThanOrEqual(44);
  expect.soft(Math.min(...targets.map(target => target.height)), 'Smallest slider target height').toBeGreaterThanOrEqual(44);
  const controls = [
    ['Slider (resonance)', '0.4'],
    ['Slider (lpf)', '800'],
    ['Slider (gain 1)', '0.5'],
    ['Slider (gain 2)', '0.5'],
  ];
  for (const [name, value] of controls) {
    const slider = editor.getByRole('slider', { name, exact: true });
    await expect(slider).toHaveAttribute('aria-valuetext', value);
  }

  const cutoff = editor.getByRole('slider', { name: 'Slider (lpf)', exact: true });
  await cutoff.press('End');
  await expect(cutoff).toBeFocused();
  await expect(cutoff).toHaveAttribute('aria-valuetext', '2000');
  await expect(input).toContainText('lpf(slider(2000,200,2000,1))');
});

test('changing a live slider changes the sound and preserves the call in the copied code', async ({ page }) => {
  await observeOutput(page);
  const source = [
    'globalThis.sliderEvaluationCount = (globalThis.sliderEvaluationCount || 0) + 1',
    'setcpm(120)',
    '$: freq(slider(440,300,800,1)).s("sine").struct("x*4").gain(.25)',
  ].join('\n');
  const { editor, input } = await enterCode(page, source);
  const slider = editor.getByRole('slider', { name: 'Slider (freq)', exact: true });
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


test('inline piano rolls, spiral, pitch wheel and print follow audible events', async ({ page }) => {
  await controlInlineVisualClock(page, [261.63, 329.63]);
  const { editor } = await enterCode(page, [
    'setcpm(60)',
    '$: note("c4 e4").s("sine").gain(.5).color("red lime")._pianoroll()._punchcard()._spiral()._pitchwheel({ edo: 0 })._print()',
  ].join('\n'));
  const cards = editor.getByRole('img', { name: 'Piano roll' });
  const spiral = editor.getByRole('img', { name: 'Spiral' }).locator('canvas');
  const wheel = editor.getByRole('img', { name: 'Pitch wheel' }).locator('canvas');
  const log = editor.getByRole('log', { name: 'Event values' });
  const check = expect.configure({ soft: true, timeout: 1500 });

  await expect(cards).toHaveCount(2);
  await page.evaluate(() => { window.inlineVisualClock.onsets.length = 0; });
  await editor.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.inlineVisualClock.renderCycle)).toBeGreaterThan(0.65);
  const [first, second] = await page.evaluate(() => window.inlineVisualClock.onsets);
  expect(second - first).toBeCloseTo(0.5, 3);
  await check(cards.locator('[data-sounding]')).toHaveCount(0);
  await check(log).toBeEmpty();

  for (const { cycle, left, note, color } of [
    { cycle: 0.06, left: '0%', note: 'c4', color: { red: true, lime: false } },
    { cycle: 0.56, left: '25%', note: 'e4', color: { red: false, lime: true } },
  ]) {
    await page.evaluate(cycle => { window.inlineVisualClock.cycle = cycle; }, cycle);
    for (const [index, call] of ['_pianoroll', '_punchcard'].entries()) {
      const sounding = cards.nth(index).locator('[data-sounding]');
      await check(sounding, `${call} highlights ${note}`).toHaveCount(1);
      await check(sounding, `${call} highlights the correct hole`).toHaveAttribute('style', new RegExp(`left: ${left};`));
    }
    await check.poll(() => activeCanvasColor(spiral), { message: `Spiral shows ${note}'s color` }).toEqual(color);
    await check.poll(() => activeCanvasColor(wheel), { message: `Pitch wheel shows ${note}'s color` }).toEqual(color);
    await check(log, `Print logs ${note}`).toContainText(`note:${note}`);
    if (note === 'c4') await check(log, 'Print leaves the next event pending').not.toContainText('note:e4');
  }
  await editor.getByRole('button', { name: 'Stop', exact: true }).click();
});

test('inline scope and spectrum show the live signal after the output clock reaches playback', async ({ page }) => {
  await observeOutput(page);
  await controlInlineVisualClock(page, [440]);
  const { editor } = await enterCode(page,
    'setcpm(60)\n$: note("a4").s("sine").gain(.5).fft(6)._scope({ scale: 4 })._spectrum()');
  const scope = editor.getByRole('img', { name: 'Oscilloscope' }).locator('canvas');
  const spectrum = editor.getByRole('img', { name: 'Spectrum' }).locator('canvas');
  const check = expect.configure({ soft: true, timeout: 1500 });
  await expect.poll(() => waveformHeight(scope)).toBeGreaterThan(0);
  const idleHeight = await waveformHeight(scope);
  expect(idleHeight).toBeLessThan(6);
  await page.evaluate(() => { window.inlineVisualClock.onsets.length = 0; });
  await editor.getByRole('button', { name: 'Play', exact: true }).click();

  // The graph is already rendering, but painters cannot show it before the output has started.
  await expect.poll(() => page.evaluate(() => window.outputLevelNear!(440))).toBeGreaterThan(-45);
  check(await waveformHeight(scope), 'Scope waits for the output clock').toBe(idleHeight);
  check(await newestSpectrumPeak(spectrum), 'Spectrum waits for the output clock').toEqual({ alpha: 0, peak: 0 });
  await page.evaluate(() => { window.inlineVisualClock.cycle = Infinity; });

  await check.poll(() => waveformHeight(scope), { message: 'Scope shows the live waveform' }).toBeGreaterThan(idleHeight + 8);
  let reading = { alpha: 0, peak: 0 };
  await check.poll(async () => {
    reading = await newestSpectrumPeak(spectrum);
    return reading.alpha;
  }, { message: 'Spectrum shows live signal energy' }).toBeGreaterThan(64);
  // The 440 Hz band in a 2048-point FFT is around 55% down the logarithmic display.
  check(reading.peak, 'Spectrum energy is in the 440 Hz band').toBeGreaterThan(0.48);
  check(reading.peak, 'Spectrum energy is in the 440 Hz band').toBeLessThan(0.65);
  await editor.getByRole('button', { name: 'Stop', exact: true }).click();
});

test('scope and spectrum stay on the audible note until the output clock advances', async ({ page }) => {
  await observeOutput(page);
  await controlInlineVisualClock(page, [440, 1760]);
  const pitchChangeCycle = 4;
  const { editor } = await enterCode(page,
    `setcpm(60)\n$: note("a4 a6").s("sine").gain(.5).fft(6).slow(${pitchChangeCycle * 2})._scope({ scale: 1 })._spectrum()`);
  const scope = editor.getByRole('img', { name: 'Oscilloscope' }).locator('canvas');
  const spectrum = editor.getByRole('img', { name: 'Spectrum' }).locator('canvas');
  const sounding = editor.locator('.learning-code-sounding').filter({ hasText: /^a[46]$/ });
  const level = (frequency: number) => page.evaluate(frequency => window.outputLevelNear!(frequency), frequency);
  const spectrumPeak = async () => (await newestSpectrumPeak(spectrum)).peak;
  await page.evaluate(() => { window.inlineVisualClock.onsets.length = 0; });
  await editor.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => level(440)).toBeGreaterThan(-45);
  await page.evaluate(() => { window.inlineVisualClock.cycle = Infinity; });
  await expect(sounding).toHaveText('a4');
  await expect.poll(() => scopeCrossings(scope)).toBeGreaterThan(8);
  await expect.poll(spectrumPeak).toBeGreaterThan(0.48);
  const firstCrossings = await scopeCrossings(scope);
  // Hold a clock position that has already produced an audible A4 frame.
  const heldCycle = await page.evaluate(() => {
    const clock = window.inlineVisualClock;
    clock.cycle = clock.audibleCycle;
    return clock.cycle;
  });
  expect(heldCycle).toBeGreaterThan(0);
  expect(heldCycle).toBeLessThan(pitchChangeCycle);

  // The graph has switched to the high tone while the audible clock stays on A4.
  await expect.poll(() => level(1760)).toBeGreaterThan(-45);
  await expect.poll(() => page.evaluate(() => window.inlineVisualClock.renderCycle)).toBeGreaterThan(pitchChangeCycle + 0.2);
  await expect(sounding).toHaveText('a4');
  expect.soft(await scopeCrossings(scope), 'Scope still shows the low tone').toBeLessThan(firstCrossings * 2);
  expect.soft(await spectrumPeak(), 'Spectrum still shows the low tone').toBeGreaterThan(0.48);

  await page.evaluate(() => { window.inlineVisualClock.cycle = Infinity; });
  await expect(sounding).toHaveText('a6');
  await expect.poll(() => scopeCrossings(scope)).toBeGreaterThan(firstCrossings * 2);
  await expect.poll(spectrumPeak).toBeLessThan(0.46);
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
