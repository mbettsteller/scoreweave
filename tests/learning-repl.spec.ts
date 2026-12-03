import { expect, test } from '@playwright/test';
import { Pattern } from '@strudel/core';
import { evaluateLearningCode } from '../src/staff-band/strudel';

function evaluate(source: string) {
  const result = evaluateLearningCode(source);
  if (!result.ok) throw new Error(result.error.raw);
  return result;
}

test('supplies tempo aliases and per-pattern cpm relative to the program tempo', () => {
  for (const tempo of ['setcpm(240)', 'setCpm(240)', 'setcps(4)', 'setCps(4)']) {
    const result = evaluate(`${tempo}
$: s("bd").cpm(480)
$: cpm(120, s("hh"))`);
    expect(result.cps).toBe(4);
    expect(result.patterns.map(({ pattern }) => pattern.queryArc(0, 1).filter(event => event.hasOnset()).length)).toEqual([2, 1]);
  }
});

test('starts tempo-less code at the pinned website tempo', () => {
  expect(evaluate('s("bd")').cps).toBe(0.5);
  expect(evaluate('').cps).toBe(0.5);
});

test('uses the pinned label counter, muting, solo and per-line id controls', () => {
  const result = evaluate(`const labelSound = new Pattern(state => pure({ s: state.controls.id }).query(state))
$: labelSound
_muted: labelSound
S$: labelSound
ordinary: labelSound
Solo: labelSound
tail_: labelSound
const finished = 1`);
  expect(result.patterns.map(({ line, sounds }) => [line, sounds])).toEqual([
    [4, ['S$1']], [6, ['Solo']],
  ]);
});

test('hush clears labels and each and resets the counter while retaining the current all transforms', () => {
  const result = evaluate(`$: s("sd")
all(fast(2))
each(fast(3))
hush()
$: new Pattern(state => pure({ s: state.controls.id }).query(state))`);
  expect(result.patterns.map(({ line, sounds }) => [line, sounds])).toEqual([[5, ['$0']]]);
  expect(result.patterns[0].pattern.queryArc(0, 1)).toHaveLength(2);
});

test('transforms each line and then the whole stack while preserving the voices and their lines', () => {
  const result = evaluate(`$: s("bd")
$: s("hh")
each(fast(2))
all(fast(2))`);
  expect(result.patterns.map(({ line, pattern }) => [line, pattern.queryArc(0, 1).map(event => event.value)])).toEqual([
    [1, Array(4).fill({ s: 'bd' })], [2, Array(4).fill({ s: 'hh' })],
  ]);
});

test('the numbered getters reproduce the pinned REPL numeric label error', () => {
  expect(evaluateLearningCode('$: s("bd").d1')).toMatchObject({
    ok: false, error: { line: 1, raw: 'id.includes is not a function' },
  });
  expect(evaluateLearningCode('$: s("bd").p9')).toMatchObject({
    ok: false, error: { line: 1, raw: 'id.includes is not a function' },
  });
  expect(evaluate('$: s("bd").q()').patterns.flatMap(({ pattern }) => pattern.queryArc(0, 1))).toEqual([]);
  expect(evaluate('const unused = s("bd")').patterns).toEqual([]);
});

test('getTime follows the supplied audible cycle when a pattern is queried', () => {
  let cycle = 2;
  const result = evaluateLearningCode('$: new Pattern(state => freq(getTime() * 100).query(state))',
    undefined, { getTime: () => cycle });
  if (!result.ok) throw new Error(result.error.raw);
  cycle = 3.5;
  expect(result.patterns[0].pattern.queryArc(0, 1).map(event => event.value)).toEqual([{ freq: 350 }]);
});

test('reports the exact source token for unknown bindings and pattern methods', () => {
  for (const [source, word] of [
    ['\n$: note("c4").rooom(.5)', 'rooom'],
    ['\n$: ntoe', 'ntoe'],
  ]) {
    expect(evaluateLearningCode(source)).toMatchObject({
      ok: false, error: {
        kind: 'function', functionName: word, line: 2, position: source.indexOf(word),
      },
    });
  }
});

test('the name check accepts lexical bindings, object methods and registered pattern methods', () => {
  const result = evaluate(`register('doubleBeat', p => p.fast(2))
const helper = { shape({ pattern }) { return pattern.doubleBeat() } }
$: helper.shape({ pattern: s("bd") })`);
  expect(result.patterns[0].pattern.queryArc(0, 1)).toHaveLength(2);
});

test('only the statements using unsupported integrations are skipped', () => {
  const result = evaluate(`setcpm(240)
$: s("bd").midi()
midi()
$: note("a4").s("sine")`);
  expect(result.patterns.map(({ line, sounds }) => [line, sounds])).toEqual([[4, ['sine']]]);
  expect(result).toMatchObject({ warnings: [
    { line: 2, functionName: 'midi', kind: 'external' },
    { line: 3, functionName: 'midi', kind: 'external' },
  ] });
});

test('keeps scalar patterns as scalar events', () => {
  for (const [source, value] of [["pure('e4')", 'e4'], ['pure(42)', 42]] as const) {
    const result = evaluate(source);
    expect(result.patterns[0].pattern.queryArc(0, 1).map(event => event.value)).toEqual([value]);
  }
});

test('accepts Kabelsalat calls with names resolved by its compiler', () => {
  const result = evaluate('s("saw").K(audioin())');
  expect(result.patterns[0].pattern.queryArc(0, 1).map(event => event.value))
    .toMatchObject([{ s: 'saw', workletSrc: 'audioin()' }]);
});

test('still checks JavaScript names passed to a Kabelsalat pattern placeholder', () => {
  const source = '$: s("saw").K(S(notepat("c4")))';
  expect(evaluateLearningCode(source)).toMatchObject({
    ok: false, error: { kind: 'function', functionName: 'notepat', position: source.indexOf('notepat') },
  });
});

test('explains omitted MIDI bindings on their dependent lines', () => {
  const source = `const kb = await midikeys('x')
const keyPattern = kb()
$keys: keyPattern.s('tri')
$: ((kb) => kb('bd'))(s)`;
  const result = evaluate(source);
  expect(result.patterns.map(({ line, sounds }) => [line, sounds])).toEqual([[4, ['bd']]]);
  expect(result.warnings?.map(({ line, kind, functionName, position, end }) =>
    [line, kind, functionName, source.slice(position, end)])).toEqual([
    [1, 'external', 'midikeys', 'midikeys'],
    [2, 'external', 'midikeys', 'kb'],
    [3, 'external', 'midikeys', 'keyPattern'],
  ]);
});

test('reports names from the JavaScript that survives the pinned transpiler', () => {
  const result = evaluate('note(`c4${ignoredInMini}`).s("sine")');
  expect(result.patterns[0].pattern.queryArc(0, 1).map(event => event.value)).toEqual([{ note: 'c4', s: 'sine' }]);
});

test('recognizes unavailable exports and Pattern methods from pinned integration packages', () => {
  const result = evaluate(`defaultmidimap({})
$: note("c4").robot(1)
const x = accelerationX
$: s("bd")`);
  expect(result.patterns.map(({ line }) => line)).toEqual([4]);
  expect(result.warnings?.map(({ line, functionName, kind }) => [line, functionName, kind])).toEqual([
    [1, 'defaultmidimap', 'external'], [2, 'robot', 'external'], [3, 'accelerationX', 'external'],
  ]);
});

test('resolves pattern methods defined by the learner at runtime', () => {
  for (const [definition, method] of [
    ['Pattern.prototype.reviewFoo = function () { return this.fast(2) }', 'reviewFoo()'],
    ["for (const name of ['reviewAa', 'reviewBb']) register(name, (n, p) => p.fast(n))", 'reviewAa(2)'],
    ["const name = 'reviewCc'; register(name, (n, p) => p.fast(n))", 'reviewCc(2)'],
    ["const add = register; add('reviewZz', (n, p) => p.fast(n))", 'reviewZz(2)'],
  ]) {
    const result = evaluate(definition + '\n$: s("bd").' + method);
    expect(result.patterns[0].pattern.queryArc(0, 1)).toHaveLength(2);
  }
  Reflect.deleteProperty(Pattern.prototype, 'reviewFoo');
});
