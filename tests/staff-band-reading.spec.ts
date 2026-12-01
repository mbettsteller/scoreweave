import { registerHooks } from 'node:module';
import { expect, test } from '@playwright/test';
import { readStaffBandMeasure } from '../src/staff-band/reading';

let evaluate: typeof import('../src/staff-band/strudel').evaluateStaffBandCode;

test.beforeAll(async () => {
  // Match Vite's resolution of Kabelsalat's ESM entry for the real Strudel packages.
  const resolution = registerHooks({
    resolve(specifier, context, nextResolve) {
      const resolved = nextResolve(specifier, context);
      return specifier === '@kabelsalat/web'
        ? nextResolve(new URL('index.mjs', resolved.url).href, context)
        : resolved;
    },
  });
  try {
    evaluate = (await import('../src/staff-band/strudel')).evaluateStaffBandCode;
  } finally {
    resolution.deregister();
  }
});

test('reads the quarter notes and rest of a labelled phrase from its own inline pattern', () => {
  const melody = '$: note("<[c4 d4 e4 f4] [g4 a4 b4 ~]>").s("piano")._staff()';
  const { bands, pattern } = evaluate(`${melody}\n$: s("bd*4")`);
  expect(bands).toHaveLength(1);
  expect(bands[0]).toMatchObject({ kind: 'inline', to: melody.length });
  expect(pattern.queryArc(0, 1)).toHaveLength(8);
  expect(readStaffBandMeasure(bands[0].pattern, 0)).toEqual({
    cycle: 0,
    clef: 'treble',
    items: [
      { kind: 'note', onset: 0, duration: 'quarter', pitch: { step: 'C', octave: 4 } },
      { kind: 'note', onset: 0.25, duration: 'quarter', pitch: { step: 'D', octave: 4 } },
      { kind: 'note', onset: 0.5, duration: 'quarter', pitch: { step: 'E', octave: 4 } },
      { kind: 'note', onset: 0.75, duration: 'quarter', pitch: { step: 'F', octave: 4 } },
    ],
  });
  expect(readStaffBandMeasure(bands[0].pattern, 1)?.items).toEqual([
    { kind: 'note', onset: 0, duration: 'quarter', pitch: { step: 'G', octave: 4 } },
    { kind: 'note', onset: 0.25, duration: 'quarter', pitch: { step: 'A', octave: 4 } },
    { kind: 'note', onset: 0.5, duration: 'quarter', pitch: { step: 'B', octave: 4 } },
    { kind: 'rest', onset: 0.75, duration: 'quarter' },
  ]);
});

test('provides one pattern per inline widget in source order and a separate large band', () => {
  const first = 'const melody = () => note("c4 d4 e4 f4")._staff()';
  const second = 'const response = note("g4 a4 b4 c5")._staff()';
  const large = '$: stack(melody(), melody(), response).staff()';
  const { bands } = evaluate([first, second, large].join('\n'));
  expect(bands.map(band => band.kind === 'inline' ? band.to : band.kind)).toEqual([
    first.length,
    first.length + second.length + 1,
    'large',
  ]);
  expect(bands[0].pattern.queryArc(0, 1).map(hap => hap.value)).toEqual([
    { note: 'c4' }, { note: 'd4' }, { note: 'e4' }, { note: 'f4' },
  ]);
  expect(bands[1].pattern.queryArc(0, 1).map(hap => hap.value)).toEqual([
    { note: 'g4' }, { note: 'a4' }, { note: 'b4' }, { note: 'c5' },
  ]);
  expect(bands[2].pattern.queryArc(0, 1)).toHaveLength(12);
});

test('re-querying a cycle of a seeded random melody returns the same timing and notes', () => {
  const { bands: [{ pattern }] } = evaluate('$: note("c4 d4 e4 f4").degrade().seed(7)._staff()');
  const notesInFirstCycle = () => pattern.queryArc(0, 1).map(hap => ({
    onset: hap.whole.begin.valueOf(), end: hap.whole.end.valueOf(), value: hap.value,
  }));
  const first = notesInFirstCycle();
  expect(first).toEqual([{ onset: 0.75, end: 1, value: { note: 'f4' } }]);
  expect(pattern.queryArc(7, 8)).toHaveLength(4);
  expect(notesInFirstCycle()).toEqual(first);
});
