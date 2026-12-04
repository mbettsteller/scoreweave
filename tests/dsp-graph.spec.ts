import { expect, test } from '@playwright/test';
import { evaluateLearningCode } from '../src/staff-band/strudel';
import { compileGraph, rewriteArithmetic } from '../src/dsp/graph';
import { renderGraph } from '../src/dsp/runner';

const sr = 8000;
const held = (frames: number) => (frame: number) => (frame < frames ? 1 : 0);

function render(source: string, options: { frames?: number; frequency?: number; hold?: number; inputs?: number[] } = {}) {
  const { frames = 4000, frequency = 440, hold = frames, inputs = [] } = options;
  return renderGraph(compileGraph(source), sr, frames, { frequency, gate: held(hold) }, inputs);
}

function crossings(samples: Float32Array) {
  let count = 0;
  for (let i = 1; i < samples.length; i++) if (samples[i - 1] < 0 && samples[i] >= 0) count++;
  return count;
}

test('an oscillator follows the note frequency and the amplitude of mul', () => {
  const out = render('saw(sFreq).mul(0.5).out()', { frames: 8000, frequency: 440 });
  expect(Math.max(...out)).toBeGreaterThan(0.4);
  expect(Math.max(...out)).toBeLessThan(0.55);
  expect(Math.min(...out)).toBeLessThan(-0.4);
  expect(crossings(out)).toBeGreaterThan(436);
  expect(crossings(out)).toBeLessThan(444);
  expect(render('sine(sFreq).out()', { frames: 8000, frequency: 200 }).reduce((a, b) => Math.max(a, b), 0)).toBeCloseTo(1, 2);
});

test('signals combine with arithmetic operators and pattern inputs', () => {
  expect(rewriteArithmetic('a / b + -c')).toBe('__op("+",(__op("/",(a),(b))),(__neg((c))))');
  const out = render('n(sFreq / pat[0] - 20).out()', { frames: 10, frequency: 440, inputs: [2] });
  expect(out[5]).toBeCloseTo(200, 3);
  expect(render('n(3 * 2).out()', { frames: 2 })[1]).toBe(6);
});

test('add with a function mixes in a processed copy, such as an echo', () => {
  const out = render('sGate.ad(0.0001, 0.0001).add(x => x.delay(0.01).mul(0.5)).out()', { frames: 200, hold: 1 });
  const peak = out.indexOf(Math.max(...out));
  expect(peak).toBeLessThan(3);
  expect(out[80 + peak]).toBeCloseTo(0.5, 1);
});

test('sGate drives an envelope that follows the gate and releases after it', () => {
  const out = render('sGate.adsr(0, 0.05, 0.5, 0.1).out()', { frames: 4000, hold: 2000 });
  expect(out[1000]).toBeCloseTo(0.5, 2);
  expect(out[2200]).toBeLessThan(0.5);
  expect(out[3999]).toBe(0);
});

test('a filter cutoff given as an envelope from 0 to 1 sweeps the sound', () => {
  const source = (cutoff: string) => `saw(sFreq).lpf(${cutoff}).out()`;
  const energy = (out: Float32Array) => out.reduce((sum, value) => sum + value * value, 0);
  expect(energy(render(source('0.1'), { frames: 4000 }))).toBeLessThan(energy(render(source('0.9'), { frames: 4000 })) / 4);
  const swept = render('saw(sFreq).lpf(sGate.ad(0.2, 0.1)).out()', { frames: 4000, hold: 4000 });
  expect(swept.every(Number.isFinite)).toBe(true);
});

test('a graph without .out() and a bad argument give a plain error', () => {
  expect(() => compileGraph('saw(sFreq)')).toThrow(/\.out\(\)/);
  expect(() => compileGraph('saw(sFreq).mul({}).out()')).toThrow(/K\(\)/);
});

test('the strudel.cc documentation examples for K() compile and sound', () => {
  const examples = [
    `n("<0 1 <2 3 2 4>>*16").scale("G#2:minor").sometimes(x => x.transpose("12 | 24")).K(() => {
      const att = S(rand.range(0, 0.05))
      const dec = S(rand.range(0.05, 0.2))
      let f = n(sFreq);
      const mod = sine(f).mul("0.1 | 0.2 | 0.3").add("[[1.5 1] | 1 | 2 | 4 | [6 4@3]]*2")
      saw(f.mul(mod)).mul(sGate.ad(att, dec)).add(x => x.delay(0.4).mul(0.3)).out()
    }).fxr(1).room(0.3)`,
    `note("A c e".fast(4)).transpose("<0 2 4 6 8>").scale("F:minor").transpose("12").s("saw")
      .K(
        saw(saw(sFreq / "2!3 16").mul(8).add(sFreq).lag("0!3 0.1")).mul(0.3)
        .mul(sGate.adsr(0, 0.15, 0.5, "0.1!3 1"))
        .lpf(sGate.adsr(0, 0.2, 0.3, 0.2).mul(1).add(0))
        .add(x => x.delay(S("0.3 0.2".fast(2))).mul(0.7))
        .add(x => x.delay("0.03 [0.08 0.01] 0.01 0.013").mul(0.77)).mul(0.7)
        .add(x => x.delay(.13).mul(0.7))
        .out()
      )`,
  ];
  for (const example of examples) {
    const result = evaluateLearningCode('$: ' + example);
    if (!result.ok) throw new Error(result.error.raw);
    expect(result.warnings ?? []).toEqual([]);
    const [{ pattern }] = result.patterns;
    const events = pattern.queryArc(0, 1) as { value: { workletSrc: string; workletInputs: number[]; note?: string | number } }[];
    expect(events.length).toBeGreaterThan(0);
    const { workletSrc, workletInputs } = events[0].value;
    const out = render(workletSrc, { frames: 8000, frequency: 220, hold: 4000, inputs: workletInputs });
    expect(out.every(Number.isFinite)).toBe(true);
    expect(Math.max(...out.map(Math.abs))).toBeGreaterThan(0.01);
  }
});
