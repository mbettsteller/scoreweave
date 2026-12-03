import { registerHooks } from 'node:module';
import { expect, test } from '@playwright/test';
import type { Pattern } from '@strudel/core';

let evaluate: typeof import('../src/staff-band/strudel').evaluateLearningCode;
let learningMethodNames: typeof import('../src/staff-band/learning-expressions').learningMethodNames;
let mini: typeof import('@strudel/mini').mini;
let n: typeof import('@strudel/core').n;

test.beforeAll(async () => {
  // Use the same Kabelsalat entry as Vite when loading Strudel in Node.
  const resolution = registerHooks({
    resolve(specifier, context, nextResolve) {
      const resolved = nextResolve(specifier, context);
      return specifier === '@kabelsalat/web'
        ? nextResolve(new URL('index.mjs', resolved.url).href, context)
        : resolved;
    },
  });
  try {
    evaluate = (await import('../src/staff-band/strudel')).evaluateLearningCode;
    ({ learningMethodNames } = await import('../src/staff-band/learning-expressions'));
    ({ mini } = await import('@strudel/mini'));
    ({ n } = await import('@strudel/core'));
  } finally {
    resolution.deregister();
  }
});

function events(pattern: Pattern) {
  return pattern.queryArc(0, 2).map(event => ({
    value: event.value,
    start: event.whole?.begin.valueOf(),
    end: event.whole?.end.valueOf(),
    onset: event.hasOnset(),
  }));
}

for (const operator of ['add', 'sub', 'mul']) {
  for (const variant of ['', 'squeeze', 'out']) {
    const name = variant ? `${operator}.${variant}` : operator;
    test(`matches Strudel core events for .${name}()`, () => {
      const pattern = mini('0 2');
      const method = Reflect.get(pattern, operator);
      const argument = variant ? mini('3 4 5') : 3;
      const expected = n(variant ? Reflect.apply(Reflect.get(method, variant), method, [argument])
        : Reflect.apply(method, pattern, [argument]));
      const result = evaluate(`n("0 2".${name}(${variant ? '"3 4 5"' : 3}))`);
      if (!result.ok) throw new Error(result.error.raw);
      expect(events(result.patterns[0].pattern)).toEqual(events(expected));
    });
  }
}

test('offers getter-backed operators in method completion', () => {
  expect(learningMethodNames()).toEqual(expect.arrayContaining(['add', 'sub', 'mul', 'div', 'mod', 'pow', 'eq']));
});

test('keeps operator joins inside the pattern method allowlist', () => {
  for (const source of [
    'n("0 2".add.call(null, 3))',
    'n("0 2".add.constructor(3))',
    'n("0 2".add["out"](3))',
    'n("0 2".firstCycleValues())',
  ]) {
    expect(evaluate(source), source).toMatchObject({ ok: false });
  }
});

test('bounds the number of events created by squeezing a pattern into each event', () => {
  expect(evaluate('n("0*48".add.squeeze("3*48"))')).toMatchObject({
    ok: false, error: { raw: 'This pattern asks for too many events per cycle.' },
  });
});

test('plays the registered segment and ribbon aliases as methods and functions', () => {
  const canonical = evaluate('n(irand(6).segment(8).ribbon(46, 1))');
  if (!canonical.ok) throw new Error(canonical.error.raw);
  for (const source of ['n(irand(6).seg(8).rib(46, 1))', 'n(rib(46, 1, seg(8, irand(6))))']) {
    const result = evaluate(source);
    if (!result.ok) throw new Error(result.error.raw);
    expect(events(result.patterns[0].pattern)).toEqual(events(canonical.patterns[0].pattern));
  }
});

test('applies timing limits through registered aliases', () => {
  for (const source of [
    'n(irand(6).seg(65))',
    'n(seg(65, irand(6)))',
    'note("c4").density(65)',
    'note("c4").rib(0, 0)',
  ]) {
    expect(evaluate(source), source).toMatchObject({ ok: false, error: {
      raw: 'The timing or repetition factor is too large for the learning editor.',
    } });
  }
});

test('setCps uses the same tempo conversion and validation as setcps', () => {
  expect(evaluate('setCps(0.75)\n$: s("bd")')).toMatchObject({ ok: true, cps: 0.75 });
  expect(evaluate('setCps(3)\n$: s("bd")')).toMatchObject({
    ok: false, error: { raw: 'Tempo must be between 1 and 120 cycles per minute.' },
  });
});

test('evaluates the pasted Strudel drum and bass parts with their tempo and piano roll', () => {
  const result = evaluate(`setCps(140/60/4)
$: s("sbd!4").trans(-2).duck("2:3:4").duckattack(.2).duckdepth(.8)
$bass: n(irand(10).sub(7).seg(16)).scale("c:minor").rib(46,1).distort("2.2:.3")
  .s("sawtooth").lpf(200).lpenv(1.104).lpq(12).orbit(2)._pianoroll()`);
  if (!result.ok) throw new Error(result.error.raw);
  expect(result.cps).toBeCloseTo(140 / 60 / 4);
  expect(result.patterns.map(({ line, sounds }) => ({ line, sounds }))).toEqual([
    { line: 2, sounds: ['sbd'] },
    { line: 3, sounds: ['sawtooth'] },
  ]);
  expect(result.punchCards.map(({ line }) => line)).toEqual([3]);
  expect(result.patterns[0].pattern.queryArc(0, 1)).toHaveLength(4);
  expect(result.patterns[1].pattern.queryArc(0, 1)).toHaveLength(16);
});
