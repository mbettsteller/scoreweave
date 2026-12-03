import { expect, test } from '@playwright/test';
import { Pattern } from '@strudel/core';
import { evaluateLearningCode, evaluateLearningCodeAsync, learningCodeNeedsAsync } from '../src/staff-band/strudel';

test('detects top-level await after Strudel lowers samples', () => {
  expect(learningCodeNeedsAsync("samples('local')\n$: s(\"bd\")")).toBe(true);
  expect(learningCodeNeedsAsync("await aliasBank('a', 'b')")).toBe(true);
  expect(learningCodeNeedsAsync("// samples('local')\n$: s(\"bd\")")).toBe(false);
  expect(learningCodeNeedsAsync("const load = async () => samples('local')\n$: s(\"bd\")")).toBe(false);
  expect(learningCodeNeedsAsync('note("a4')).toBe(false);
});

test('loads with supplied bindings and keeps overlapping evaluation collectors independent', async () => {
  const prototype = Object.getOwnPropertyDescriptors(Pattern.prototype);
  const calls: unknown[] = [];
  let release = () => {};
  const loading = new Promise<void>(resolve => { release = resolve; });
  const pending = evaluateLearningCodeAsync(`setCps(0.75)
samples('local', 'base', { key: 'drums' })
await aliasBank('drums', 'local')
$: s("bd")._pianoroll()`, {
    samples: (...args: unknown[]) => { calls.push(args); return loading; },
    aliasBank: async (...args: unknown[]) => { calls.push(args); },
  });
  try {
    expect(calls).toEqual([['local', 'base', { key: 'drums' }]]);
    expect(Object.getOwnPropertyDescriptors(Pattern.prototype)).toEqual(prototype);
    expect(evaluateLearningCode('$: note("a4").s("sine")._staff()')).toMatchObject({
      ok: true, patterns: [{ line: 1, sounds: ['sine'] }], bands: [{ line: 1 }], punchCards: [],
    });
  } finally {
    release();
  }
  await expect(pending).resolves.toMatchObject({
    ok: true, cps: 0.75, patterns: [{ line: 4, sounds: ['bd'] }], bands: [], punchCards: [{ line: 4 }],
  });
  expect(calls).toEqual([['local', 'base', { key: 'drums' }], ['drums', 'local']]);
  expect(Object.getOwnPropertyDescriptors(Pattern.prototype)).toEqual(prototype);
});

test('attributes a rejected sample load to its top-level source line', async () => {
  const result = await evaluateLearningCodeAsync("$: s(\"bd\")\n\nsamples('missing')", {
    samples: async () => { throw new Error('Sample map missing'); },
  });
  expect(result).toMatchObject({
    ok: false, error: { kind: 'pattern', line: 3, raw: 'Sample map missing' },
  });
});
