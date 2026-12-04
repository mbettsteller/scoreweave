import { expect, test } from '@playwright/test';
import { AdEnvelope, AdsrEnvelope, DelayLine, Lag, Biquad } from '../src/dsp/cores';

const sr = 1000;

function run<T>(count: number, step: (index: number) => T) {
  return Array.from({ length: count }, (_, index) => step(index));
}

test('the ADSR envelope rises, decays to the sustain level, holds and releases linearly', () => {
  const env = new AdsrEnvelope(sr);
  // attack 0.1 s, decay 0.1 s, sustain 0.5, release 0.2 s; gate high for 400 samples
  const high = run(400, () => env.next(1, 0.1, 0.1, 0.5, 0.2));
  expect(high[49]).toBeCloseTo(0.5, 1);
  expect(Math.max(...high)).toBeCloseTo(1, 2);
  expect(high[99]).toBeCloseTo(1, 1);
  expect(high[149]).toBeCloseTo(0.75, 1);
  expect(high[399]).toBeCloseTo(0.5, 5);
  const low = run(300, () => env.next(0, 0.1, 0.1, 0.5, 0.2));
  expect(low[99]).toBeCloseTo(0.25, 1);
  expect(low[299]).toBe(0);
});

test('the ADSR envelope retriggers from its current level', () => {
  const env = new AdsrEnvelope(sr);
  run(50, () => env.next(1, 0.1, 0.1, 0.5, 0.2));
  const level = env.next(0, 0.1, 0.1, 0.5, 0.2);
  run(10, () => env.next(0, 0.1, 0.1, 0.5, 0.2));
  const first = env.next(1, 0.1, 0.1, 0.5, 0.2);
  expect(level).toBeGreaterThan(0.3);
  expect(first).toBeGreaterThan(level * 0.5);
  expect(first).toBeLessThan(level + 0.05);
});

test('the AD envelope runs its whole shape from one trigger', () => {
  const env = new AdEnvelope(sr);
  const values = run(300, index => env.next(index === 0 ? 1 : 0, 0.05, 0.1));
  expect(Math.max(...values)).toBeCloseTo(1, 1);
  expect(values[49]).toBeGreaterThan(0.9);
  expect(values[299]).toBe(0);
});

test('the delay line returns its input after the requested number of samples', () => {
  const delay = new DelayLine(sr, 1);
  const out = run(30, index => delay.next(index === 0 ? 1 : 0, 0.01));
  expect(out.findIndex(value => value === 1)).toBe(10);
  expect(out.filter(value => value !== 0)).toHaveLength(1);
});

test('the lag follows a step with the given time constant', () => {
  const lag = new Lag(sr);
  const out = run(200, () => lag.next(1, 0.1));
  expect(out[99]).toBeGreaterThan(0.6);
  expect(out[99]).toBeLessThan(0.66);
  expect(out[0]).toBeLessThan(0.02);
});

function gainAt(kind: 'lowpass' | 'highpass' | 'bandpass', cutoff: number, tone: number, rate = 48000) {
  const filter = new Biquad(rate, kind);
  const samples = rate;
  let energy = 0;
  for (let i = 0; i < samples; i++) {
    const out = filter.next(Math.sin(2 * Math.PI * tone * i / rate), cutoff, Math.SQRT1_2);
    if (i >= samples / 2) energy += out * out;
  }
  // amplitude of a sine with the measured power
  return Math.sqrt(2 * energy / (samples / 2));
}

test('the low-pass filter passes the band below the cutoff and is 3 dB down at the cutoff', () => {
  expect(gainAt('lowpass', 1000, 100)).toBeGreaterThan(0.98);
  expect(gainAt('lowpass', 1000, 1000)).toBeCloseTo(Math.SQRT1_2, 1);
  expect(gainAt('lowpass', 1000, 8000)).toBeLessThan(0.02);
});

test('the high-pass and band-pass filters reject the band they should', () => {
  expect(gainAt('highpass', 1000, 100)).toBeLessThan(0.02);
  expect(gainAt('highpass', 1000, 8000)).toBeGreaterThan(0.95);
  expect(gainAt('bandpass', 1000, 1000)).toBeGreaterThan(0.95);
  expect(gainAt('bandpass', 1000, 50)).toBeLessThan(0.1);
});

test('the filter stays finite for extreme cutoffs and input', () => {
  const filter = new Biquad(48000, 'lowpass');
  for (let i = 0; i < 5000; i++) {
    const out = filter.next(i % 2 ? 1e6 : -1e6, i % 3 ? 1e9 : -5, 0.01);
    expect(Number.isFinite(out)).toBe(true);
  }
});
