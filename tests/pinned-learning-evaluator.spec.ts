import { expect, test } from '@playwright/test';
import { registerHooks } from 'node:module';

let evaluateLearningCode: typeof import('../src/staff-band/strudel').evaluateLearningCode;

test.beforeAll(async () => {
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      const resolved = nextResolve(specifier, context);
      return specifier === '@kabelsalat/web'
        ? nextResolve(new URL('index.mjs', resolved.url).href, context)
        : resolved;
    },
  });
  try {
    ({ evaluateLearningCode } = await import('../src/staff-band/strudel'));
  } finally {
    hook.deregister();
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
