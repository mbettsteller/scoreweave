import { registerHooks } from 'node:module';
import { expect, test } from '@playwright/test';

let evaluate: typeof import('../src/staff-band/strudel').evaluateStaffBandCode;
let createStaffBandReader: typeof import('../src/staff-band/reading').createStaffBandReader;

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
    ({ createStaffBandReader } = await import('../src/staff-band/reading'));
  } finally {
    resolution.deregister();
  }
});

test('reads the quarter notes and rest of a labelled phrase from its own inline pattern', () => {
  const melody = '$: note("<[c4 d4 e4 f4] [g4 a4 b4 ~]>").s("piano")._staff()';
  const { bands, pattern } = evaluate(`${melody}\n$: s("bd*4")`);
  expect(bands).toHaveLength(1);
  const [band] = bands;
  expect(band).toMatchObject({ kind: 'inline', to: melody.length });
  if (band.kind !== 'inline') throw new Error('Expected the Tune to request an inline band');
  expect(pattern.queryArc(0, 1)).toHaveLength(8);
  const readMeasure = createStaffBandReader(pattern, { widgetId: band.id });
  expect(readMeasure(0)).toEqual({
    cycle: 0,
    clef: 'treble',
    marks: [],
    items: [
      { kind: 'note', onset: 0, duration: 'quarter', pitch: { step: 'C', octave: 4 } },
      { kind: 'note', onset: 0.25, duration: 'quarter', pitch: { step: 'D', octave: 4 } },
      { kind: 'note', onset: 0.5, duration: 'quarter', pitch: { step: 'E', octave: 4 } },
      { kind: 'note', onset: 0.75, duration: 'quarter', pitch: { step: 'F', octave: 4 } },
    ],
  });
  expect(readMeasure(1)?.items).toEqual([
    { kind: 'note', onset: 0, duration: 'quarter', pitch: { step: 'G', octave: 4 } },
    { kind: 'note', onset: 0.25, duration: 'quarter', pitch: { step: 'A', octave: 4 } },
    { kind: 'note', onset: 0.5, duration: 'quarter', pitch: { step: 'B', octave: 4 } },
    { kind: 'rest', onset: 0.75, duration: 'quarter' },
  ]);
});

test('reads fast notes and fills subdivisions that are silent with rests of the same length', () => {
  const { pattern } = evaluate('note("[c4 ~ d4 ~] [e4 ~] ~ g4")');
  expect(createStaffBandReader(pattern)(0)?.items.map(({ kind, onset, duration }) => [kind, onset, duration])).toEqual([
    ['note', 0, 'sixteenth'],
    ['rest', 1 / 16, 'sixteenth'],
    ['note', 2 / 16, 'sixteenth'],
    ['rest', 3 / 16, 'sixteenth'],
    ['note', 4 / 16, 'eighth'],
    ['rest', 6 / 16, 'dotted-quarter'],
    ['note', 12 / 16, 'quarter'],
  ]);
});

test('writes a duration of five sixteenths as a tie and a duration of three as a dotted eighth', () => {
  const { pattern } = evaluate('note("[c4@5 d4@3 ~@8]")');
  expect(createStaffBandReader(pattern)(0)?.items).toEqual([
    { kind: 'note', onset: 0, duration: 'quarter', pitch: { step: 'C', octave: 4 }, tieToNext: true },
    { kind: 'note', onset: 1 / 4, duration: 'sixteenth', pitch: { step: 'C', octave: 4 } },
    { kind: 'note', onset: 5 / 16, duration: 'dotted-eighth', pitch: { step: 'D', octave: 4 } },
    { kind: 'rest', onset: 1 / 2, duration: 'half' },
  ]);
});

test('preserves named enharmonic pitches and spells MIDI and frequency pitches with sharps', () => {
  const { pattern } = evaluate('stack(note("c#4 db4 63 ~"), freq("~ ~ ~ 369.9944227116344"))');
  const items = createStaffBandReader(pattern)(0)?.items;
  expect(items?.flatMap(item => item.kind === 'note' ? [item.pitch] : [])).toEqual([
    { step: 'C', octave: 4, accidental: 'sharp' },
    { step: 'D', octave: 4, accidental: 'flat' },
    { step: 'D', octave: 4, accidental: 'sharp' },
    { step: 'F', octave: 4, accidental: 'sharp' },
  ]);
});

test('keeps the initial bass clef in later cycles and marks pitches above its ledger range', () => {
  const { pattern } = evaluate('note("<[g1 a2 a4 b4] [a2 a2 a2 a2] [g4 a4 b4 c5]>")');
  const readMeasure = createStaffBandReader(pattern);
  expect(readMeasure(0)).toMatchObject({
    clef: 'bass',
    items: [
      { kind: 'note', onset: 0, pitch: { step: 'G', octave: 1 } },
      { kind: 'note', onset: 0.25, pitch: { step: 'A', octave: 2 } },
      { kind: 'note', onset: 0.5, pitch: { step: 'A', octave: 4 } },
    ],
    marks: [{ onset: 0.75, reason: 'out-of-range' }],
  });
  expect(readMeasure(2)).toMatchObject({
    clef: 'bass',
    items: [
      { kind: 'note', onset: 0, pitch: { step: 'G', octave: 4 } },
      { kind: 'note', onset: 0.25, pitch: { step: 'A', octave: 4 } },
    ],
    marks: [{ onset: 0.5, reason: 'out-of-range' }, { onset: 0.75, reason: 'out-of-range' }],
  });
});

test('marks every overlapping onset as a chord and still writes the following note and silence', () => {
  const { pattern } = evaluate('stack(note("c4 ~"), note("~ d4 ~ ~"), note("~ ~ e4 ~"))');
  expect(createStaffBandReader(pattern)(0)).toEqual({
    cycle: 0,
    clef: 'treble',
    marks: [{ onset: 0, reason: 'chord' }, { onset: 0.25, reason: 'chord' }],
    items: [
      { kind: 'note', onset: 0.5, duration: 'quarter', pitch: { step: 'E', octave: 4 } },
      { kind: 'rest', onset: 0.75, duration: 'quarter' },
    ],
  });
});

test('marks a drum with a sample index as unpitched', () => {
  const { pattern } = evaluate('stack(s("bd:2 ~ ~ ~"), note("~ c4 ~ ~"))');
  expect(createStaffBandReader(pattern)(0)).toMatchObject({
    marks: [{ onset: 0, reason: 'unpitched' }],
    items: [
      { kind: 'note', onset: 0.25, pitch: { step: 'C', octave: 4 } },
      { kind: 'rest', onset: 0.5, duration: 'half' },
    ],
  });
});

test('marks triplet subdivisions at their actual onsets and still writes the later quarter note', () => {
  const { pattern } = evaluate('note("[c4 d4 e4] g4 ~ ~")');
  expect(createStaffBandReader(pattern)(0)).toMatchObject({
    marks: [
      { onset: 0, reason: 'off-grid' },
      { onset: 1 / 12, reason: 'off-grid' },
      { onset: 1 / 6, reason: 'off-grid' },
    ],
    items: [
      { kind: 'note', onset: 0.25, duration: 'quarter', pitch: { step: 'G', octave: 4 } },
      { kind: 'rest', onset: 0.5, duration: 'half' },
    ],
  });
});

test('marks a crossing at its onset and leaves space for the carried sound in the next measure', () => {
  const { pattern } = evaluate('note("<[~ d4] [c4 ~ ~ ~]>").late(0.25)');
  const readMeasure = createStaffBandReader(pattern);
  expect(readMeasure(0)).toMatchObject({
    marks: [{ onset: 0.75, reason: 'crosses-measure' }],
    items: [
      { kind: 'rest', onset: 0, duration: 'half' },
      { kind: 'rest', onset: 0.5, duration: 'quarter' },
    ],
  });
  expect(readMeasure(1)).toMatchObject({
    marks: [],
    items: [
      { kind: 'note', onset: 0.25, duration: 'quarter', pitch: { step: 'C', octave: 4 } },
      { kind: 'rest', onset: 0.5, duration: 'half' },
    ],
  });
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

test('reads notation from the pinned Strudel sequence and mini functions', () => {
  const { bands: [{ pattern }] } = evaluate(`seq("c4", mini('d4')).note().staff()`);
  expect(createStaffBandReader(pattern)(0).items).toEqual([
    { kind: 'note', onset: 0, duration: 'half', pitch: { step: 'C', octave: 4 } },
    { kind: 'note', onset: 0.5, duration: 'half', pitch: { step: 'D', octave: 4 } },
  ]);
});

test('re-querying a cycle of a seeded random melody returns the same timing and notes', () => {
  const { bands: [{ pattern }] } = evaluate('$: note("c4 d4 e4 f4").degrade().seed(7)._staff()');
  const notesInFirstCycle = () => pattern.queryArc(0, 1).filter(hap => hap.hasOnset()).map(hap => ({
    onset: hap.whole.begin.valueOf(), end: hap.whole.end.valueOf(), value: hap.value,
  }));
  const first = notesInFirstCycle();
  expect(first).toEqual([{ onset: 0.75, end: 1, value: { note: 'f4' } }]);
  expect(pattern.queryArc(7, 8)).toHaveLength(4);
  expect(notesInFirstCycle()).toEqual(first);
});
