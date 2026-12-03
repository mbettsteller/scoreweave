import { expect, test } from '@playwright/test';
import { middleC } from '../src/rhythm';
import { freshTune, type Tune } from '../src/tune';
import { tuneCode } from '../src/tune-code';
import { parseTuneCode, readTuneLines } from '../src/tune-code-parse';
import { cMajorPitches } from '../src/phrase';

const pitch = (name: string) => cMajorPitches.find(candidate => candidate.token === name)!;

const sample: Tune = [
  { pitch: pitch('c4'), rest: false }, { pitch: pitch('e4'), rest: false },
  { pitch: middleC, rest: true }, { pitch: pitch('g4'), rest: false },
  { pitch: pitch('c5'), rest: false }, { pitch: middleC, rest: true },
  { pitch: pitch('b4'), rest: false }, { pitch: pitch('d4'), rest: false },
];

test('the exact generated melody opens as a Tune with its sound', () => {
  expect(parseTuneCode('$: note("<[c4 e4 ~ g4] [c5 ~ b4 d4]>").s("piano")._staff()')).toEqual({ tune: sample, sound: 'piano' });
  expect(parseTuneCode('$: note("<[c4 e4 ~ g4] [c5 ~ b4 d4]>").s("marimba")')).toEqual({ tune: sample, sound: 'marimba' });
  expect(parseTuneCode('  $: note( "<[c4 c4 c4 c4] [c4 c4 c4 c4]>" ).s( "my_voice" )._staff()  ')?.sound).toBe('voice');
});

test('generated Tune code round-trips for piano and marimba', () => {
  for (const name of ['piano', 'marimba'] as const) {
    const { melody } = tuneCode(sample, { name }, undefined);
    expect(parseTuneCode(melody)).toEqual({ tune: sample, sound: name });
  }
  expect(parseTuneCode(tuneCode(freshTune(), { name: 'piano' }).melody)?.tune).toEqual(freshTune());
});

test('any other melody does not fit', () => {
  for (const code of [
    '', '$: s("bd")',
    '$: note("<[c4 e4 ~ g4]>").s("piano")',
    '$: note("<[c4 e4 ~ g4] [c5 ~ b4]>").s("piano")',
    '$: note("<[c4 e4 ~ g4] [c5 ~ b4 d4 e4]>").s("piano")',
    '$: note("<[c4 e4 ~ g4] [c5 ~ b4 d5]>").s("piano")',
    '$: note("<[c4 e4 ~ g4] [c5 ~ b4 d4]>").s("organ")',
    '$: note("<[c4 e4 ~ g4] [c5 ~ b4 d4]>").s("piano").gain(0.5)',
    '$: note("<[c4 e4 ~ g4] [c5 ~ b4 d4]>").s("piano")._staff().slow(2)',
    '$: note("c4 e4 ~ g4 c5 ~ b4 d4").s("piano")',
    '$: note("<[c4*2 e4 ~ g4] [c5 ~ b4 d4]>").s("piano")',
    '$: note("<[c4 e4 ~ g4] [c5 ~ b4 d4]>").s("piano"); alert(1)',
    '$: note("<[c4 e4 ~ g4] [c5 ~ b4 d4]>").s("piano")\n$: s("bd")',
    '_$: note("<[c4 e4 ~ g4] [c5 ~ b4 d4]>").s("piano")',
    'note("<[c4 e4 ~ g4] [c5 ~ b4 d4]>").s("piano")',
  ]) expect(parseTuneCode(code), code).toBeUndefined();
});

test('melody lines are read from mixed code; the first fitting one opens and the others are named', () => {
  const fit = '$: note("<[c4 e4 ~ g4] [c5 ~ b4 d4]>").s("piano")._staff()';
  const code = `setcpm(100/4)\n${fit}\n$: s("bd*4")\n$: note("c4").s("piano")\n${fit}`;
  const read = readTuneLines(code);
  expect(read.parsed).toEqual({ tune: sample, sound: 'piano' });
  expect(read.misfits).toEqual([{ line: 4, text: '$: note("c4").s("piano")' }, { line: 5, text: fit }]);
  expect(readTuneLines('$: s("bd")').misfits).toEqual([]);
  expect(readTuneLines('$: note("c4")').parsed).toBeUndefined();
});
